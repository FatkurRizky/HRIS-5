import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { AttendanceStatus } from '@prisma/client';
import { ActivityLogService } from '../activity-log/activity-log.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { DEFAULT_KAMPUS_UNP_LOCATION } from '../office-location/office-location.constants.js';
import {
  calculatePayrollBreakdown,
  EMPLOYEE_PAYROLL_INCLUDE,
  normalizePeriod,
} from '../payroll/payroll-calculator.js';
import { ClockAttendanceDto } from './dto/clock-attendance.dto.js';

const EARTH_RADIUS_METERS = 6371000;
const WORK_START_HOUR = 8; // 08:00
const WORK_END_HOUR = 17; // 17:00

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly activityLog?: ActivityLogService,
  ) {}

  /**
   * Menghitung waktu zona WIB (Asia/Jakarta, UTC+7) secara akurat tanpa terpengaruh perbedaan TZ server.
   */
  getWibDate(date = new Date()): Date {
    const utc = date.getTime() + date.getTimezoneOffset() * 60000;
    return new Date(utc + 7 * 3600000);
  }

  /**
   * Sinkronisasi kalkulasi payroll jika sudah dibuat draft pada periode berjalan.
   */
  private async syncEmployeeDraftPayroll(employeeId: string, date: Date) {
    const month = date.getUTCMonth() + 1;
    const year = date.getUTCFullYear();

    const draftPayroll = await this.prisma.payrollRecord.findUnique({
      where: {
        employeeId_periodMonth_periodYear: {
          employeeId,
          periodMonth: month,
          periodYear: year,
        },
      },
    });

    if (draftPayroll && draftPayroll.status === 'DRAFT') {
      const { startDate, endDate } = normalizePeriod(month, year);
      const fullEmployee = await this.prisma.employee.findUnique({
        where: { id: employeeId },
        include: {
          ...EMPLOYEE_PAYROLL_INCLUDE,
          salary: true,
          attendances: {
            where: { date: { gte: startDate, lte: endDate } },
          },
        },
      });

      if (fullEmployee) {
        const calc = calculatePayrollBreakdown(
          fullEmployee,
          fullEmployee.attendances,
        );
        await this.prisma.payrollRecord.update({
          where: { id: draftPayroll.id },
          data: {
            baseSalary: calc.baseSalary,
            allowance: calc.allowance,
            overtime: calc.overtime,
            deductions: calc.deductions,
            bpjs: calc.bpjs,
            pph21: calc.pph21,
            total: calc.total,
          },
        });
      }
    }
  }

  /**
   * Menghitung jarak 2 koordinat GPS dalam satuan meter menggunakan Haversine Formula.
   */
  calculateHaversineDistance(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
  ): number {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) *
        Math.cos(toRad(lat2)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return EARTH_RADIUS_METERS * c;
  }

  private extractCoords(dto: ClockAttendanceDto): {
    latitude: number;
    longitude: number;
  } {
    const latitude = dto.latitude ?? dto.lat;
    const longitude = dto.longitude ?? dto.long;

    if (latitude === undefined || longitude === undefined) {
      throw new BadRequestException(
        'Koordinat GPS (latitude/lat dan longitude/long) wajib dikirim',
      );
    }

    return { latitude, longitude };
  }

  private getTodayDateOnly(now = new Date()): Date {
    const wibNow = this.getWibDate(now);
    return new Date(
      Date.UTC(wibNow.getFullYear(), wibNow.getMonth(), wibNow.getDate()),
    );
  }

  private async validateLocationWithinRadius(
    latitude: number,
    longitude: number,
  ) {
    const activeLocations = await this.prisma.officeLocation.findMany({
      where: { isActive: true },
    });

    const locationsToCheck =
      activeLocations.length > 0
        ? activeLocations
        : [
            {
              id: 'default-kampus-2-unp',
              ...DEFAULT_KAMPUS_UNP_LOCATION,
              isActive: true,
              createdAt: new Date(),
              updatedAt: new Date(),
            },
          ];

    let nearestOffice = locationsToCheck[0];
    let minDistance = this.calculateHaversineDistance(
      latitude,
      longitude,
      nearestOffice.latitude,
      nearestOffice.longitude,
    );

    for (let i = 1; i < locationsToCheck.length; i++) {
      const loc = locationsToCheck[i];
      const dist = this.calculateHaversineDistance(
        latitude,
        longitude,
        loc.latitude,
        loc.longitude,
      );
      if (dist < minDistance) {
        minDistance = dist;
        nearestOffice = loc;
      }
    }

    const roundedDistance = Math.round(minDistance);

    if (minDistance > nearestOffice.radius) {
      throw new BadRequestException(
        `Anda berada di luar area kantor (${roundedDistance}m, batas radius: ${nearestOffice.radius}m). Silakan dekati lokasi kantor untuk mencatat kehadiran.`,
      );
    }

    return { office: nearestOffice, distanceMeters: roundedDistance };
  }

  private async getEmployeeByUserId(userId: string) {
    let employee = await this.prisma.employee.findUnique({
      where: { userId },
      include: { user: true },
    });

    if (!employee) {
      const user = await this.prisma.user.findUnique({ where: { id: userId } });
      if (!user) {
        throw new NotFoundException('Pengguna tidak ditemukan');
      }
      employee = await this.prisma.employee.create({
        data: {
          userId: user.id,
          nik: `EMP-${Date.now().toString().slice(-6)}`,
          status: 'TETAP',
          leaveQuota: 12,
        },
        include: { user: true },
      });
    }

    return employee;
  }

  async clockIn(userId: string, dto: ClockAttendanceDto) {
    const employee = await this.getEmployeeByUserId(userId);
    if (employee.user && employee.user.role !== 'EMPLOYEE') {
      throw new ForbiddenException(
        'Absensi hanya diperuntukkan bagi karyawan (EMPLOYEE)',
      );
    }
    const { latitude, longitude } = this.extractCoords(dto);

    const { office, distanceMeters } = await this.validateLocationWithinRadius(
      latitude,
      longitude,
    );

    const now = new Date();
    const wibNow = this.getWibDate(now);
    const today = this.getTodayDateOnly(now);

    const existing = await this.prisma.attendance.findUnique({
      where: {
        employeeId_date: {
          employeeId: employee.id,
          date: today,
        },
      },
    });

    if (existing) {
      throw new ConflictException('Anda sudah melakukan clock-in hari ini');
    }

    // Status LATE jika lewat jam 08:00:59 WIB
    const isLate =
      wibNow.getHours() > WORK_START_HOUR ||
      (wibNow.getHours() === WORK_START_HOUR && wibNow.getMinutes() > 0);

    const status: AttendanceStatus = isLate ? 'LATE' : 'PRESENT';

    const record = await this.prisma.attendance.create({
      data: {
        employeeId: employee.id,
        date: today,
        clockIn: now,
        latitude,
        longitude,
        status,
      },
    });

    await this.syncEmployeeDraftPayroll(employee.id, today);

    const officeLabel = office?.name ?? 'Default Office';
    await this.activityLog?.record({
      actorUserId: userId,
      actorEmail: employee.user?.email ?? userId,
      action:
        status === 'LATE'
          ? `Clock in terlambat, jarak ${distanceMeters}m dari ${officeLabel}`
          : `Clock in, dalam radius ${office?.radius ?? 200}m ${officeLabel}`,
      category: 'ATTENDANCE',
      level: status === 'LATE' ? 'WARNING' : 'INFO',
    });

    return {
      message:
        status === 'LATE'
          ? 'Clock-in berhasil dicatat (Terlambat)'
          : 'Clock-in berhasil dicatat (Tepat Waktu)',
      distanceMeters,
      officeName: officeLabel,
      attendance: record,
    };
  }

  async clockOut(userId: string, dto: ClockAttendanceDto) {
    const employee = await this.getEmployeeByUserId(userId);
    if (employee.user && employee.user.role !== 'EMPLOYEE') {
      throw new ForbiddenException(
        'Absensi hanya diperuntukkan bagi karyawan (EMPLOYEE)',
      );
    }
    const { latitude, longitude } = this.extractCoords(dto);

    const { office, distanceMeters } = await this.validateLocationWithinRadius(
      latitude,
      longitude,
    );

    const now = new Date();
    const wibNow = this.getWibDate(now);
    const today = this.getTodayDateOnly(now);

    const existing = await this.prisma.attendance.findUnique({
      where: {
        employeeId_date: {
          employeeId: employee.id,
          date: today,
        },
      },
    });

    if (!existing) {
      throw new BadRequestException(
        'Anda belum melakukan clock-in pada hari ini',
      );
    }

    if (existing.clockOut) {
      throw new ConflictException('Anda sudah melakukan clock-out hari ini');
    }

    // Hitung lembur (overtime) jika pulang lewat jam 17:00 WIB
    const wibHours = wibNow.getHours();
    const wibMinutes = wibNow.getMinutes();
    let overtimeMinutes = 0;
    if (
      wibHours > WORK_END_HOUR ||
      (wibHours === WORK_END_HOUR && wibMinutes > 0)
    ) {
      overtimeMinutes = (wibHours - WORK_END_HOUR) * 60 + wibMinutes;
    }
    if (dto.simulateOvertimeMinutes && dto.simulateOvertimeMinutes > 0) {
      overtimeMinutes = Math.max(overtimeMinutes, dto.simulateOvertimeMinutes);
    }

    const updated = await this.prisma.attendance.update({
      where: { id: existing.id },
      data: {
        clockOut: now,
        clockOutLat: latitude,
        clockOutLong: longitude,
        overtimeMinutes,
      },
    });

    await this.syncEmployeeDraftPayroll(employee.id, today);

    const officeLabel = office?.name ?? 'Default Office';
    await this.activityLog?.record({
      actorUserId: userId,
      actorEmail: employee.user?.email ?? userId,
      action:
        overtimeMinutes > 0
          ? `Clock out lembur ${overtimeMinutes} menit, jarak ${distanceMeters}m dari ${officeLabel}`
          : `Clock out, jarak ${distanceMeters}m dari ${officeLabel}`,
      category: 'ATTENDANCE',
      level: 'INFO',
    });

    const overtimeHours = Math.floor(overtimeMinutes / 60);
    return {
      message:
        overtimeHours > 0
          ? `Clock-out berhasil dicatat (Lembur ${overtimeHours} jam)`
          : 'Clock-out berhasil dicatat',
      distanceMeters,
      officeName: officeLabel,
      attendance: updated,
    };
  }

  async resetToday(userId: string) {
    const employee = await this.getEmployeeByUserId(userId);
    if (employee.user && employee.user.role !== 'EMPLOYEE') {
      throw new ForbiddenException(
        'Absensi hanya diperuntukkan bagi karyawan (EMPLOYEE)',
      );
    }
    const today = this.getTodayDateOnly(new Date());

    await this.prisma.attendance.deleteMany({
      where: {
        employeeId: employee.id,
        date: today,
      },
    });

    await this.syncEmployeeDraftPayroll(employee.id, today);

    return { message: 'Presensi hari ini berhasil di-reset' };
  }

  async getMyRecords(userId: string, month?: number, year?: number) {
    const employee = await this.getEmployeeByUserId(userId);
    if (employee.user && employee.user.role !== 'EMPLOYEE') {
      throw new ForbiddenException(
        'Absensi hanya diperuntukkan bagi karyawan (EMPLOYEE)',
      );
    }
    const where: Record<string, unknown> = { employeeId: employee.id };

    if (month && year) {
      const { startDate, endDate } = normalizePeriod(month, year);
      where.date = { gte: startDate, lte: endDate };
    }

    return this.prisma.attendance.findMany({
      where,
      orderBy: { date: 'desc' },
    });
  }

  async getTeamRecords(userId: string, date?: string) {
    const manager = await this.getEmployeeByUserId(userId);

    const where: Record<string, unknown> = {
      employee: {
        managerId: manager.id,
        user: { role: 'EMPLOYEE' },
      },
    };

    if (date) {
      where.date = new Date(date);
    }

    return this.prisma.attendance.findMany({
      where,
      include: {
        employee: {
          include: {
            user: { select: { id: true, name: true, email: true } },
            department: true,
            position: true,
          },
        },
      },
      orderBy: { date: 'desc' },
    });
  }

  async findAll(filters: {
    date?: string;
    startDate?: string;
    endDate?: string;
    departmentId?: string;
    status?: AttendanceStatus;
  }) {
    const where: Record<string, unknown> = {
      employee: {
        user: { role: 'EMPLOYEE' },
        ...(filters.departmentId ? { departmentId: filters.departmentId } : {}),
      },
    };

    if (filters.date) {
      where.date = new Date(filters.date);
    } else if (filters.startDate || filters.endDate) {
      where.date = {
        ...(filters.startDate ? { gte: new Date(filters.startDate) } : {}),
        ...(filters.endDate ? { lte: new Date(filters.endDate) } : {}),
      };
    }

    if (filters.status) {
      where.status = filters.status;
    }

    return this.prisma.attendance.findMany({
      where,
      include: {
        employee: {
          include: {
            user: { select: { id: true, name: true, email: true } },
            department: true,
            position: true,
          },
        },
      },
      orderBy: [{ date: 'desc' }, { clockIn: 'desc' }],
    });
  }

  async getMonthlyRecap(month: number, year: number) {
    if (!month || !year || month < 1 || month > 12) {
      throw new BadRequestException('Parameter month (1-12) dan year wajib valid');
    }

    const { startDate, endDate } = normalizePeriod(month, year);

    const employees = await this.prisma.employee.findMany({
      where: {
        user: { role: 'EMPLOYEE' },
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
        department: true,
        position: true,
        attendances: {
          where: {
            date: { gte: startDate, lte: endDate },
          },
        },
        leaveRequests: {
          where: {
            status: 'HR_APPROVED',
            startDate: { lte: endDate },
            endDate: { gte: startDate },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return employees.map((emp) => {
      let presentCount = 0;
      let lateCount = 0;
      let alphaCount = 0;
      let leaveAttendanceCount = 0;
      let totalOvertimeMinutes = 0;
      let totalWorkMinutes = 0;

      for (const att of emp.attendances) {
        if (att.status === 'PRESENT') presentCount++;
        else if (att.status === 'LATE') {
          presentCount++;
          lateCount++;
        } else if (att.status === 'ALPHA') alphaCount++;
        else if (att.status === 'LEAVE') leaveAttendanceCount++;

        totalOvertimeMinutes += att.overtimeMinutes;
        if (att.clockIn && att.clockOut) {
          const diffMs =
            new Date(att.clockOut).getTime() - new Date(att.clockIn).getTime();
          if (diffMs > 0) {
            totalWorkMinutes += Math.round(diffMs / 60000);
          }
        }
      }

      const approvedLeaveDays = emp.leaveRequests.reduce(
        (sum, req) => sum + req.workDays,
        0,
      );

      return {
        employeeId: emp.id,
        name: emp.user.name,
        email: emp.user.email,
        nik: emp.nik,
        department: emp.department?.name ?? null,
        position: emp.position?.name ?? null,
        period: { month, year },
        summary: {
          present: presentCount,
          late: lateCount,
          alpha: alphaCount,
          leave: Math.max(leaveAttendanceCount, approvedLeaveDays),
          workMinutes: totalWorkMinutes,
          workHours: Math.round((totalWorkMinutes / 60) * 100) / 100,
          overtimeMinutes: totalOvertimeMinutes,
          overtimeHours: Math.round((totalOvertimeMinutes / 60) * 100) / 100,
        },
      };
    });
  }

  async getMyMonthlyRecap(userId: string, month: number, year: number) {
    const employee = await this.getEmployeeByUserId(userId);
    if (employee.user && employee.user.role !== 'EMPLOYEE') {
      throw new ForbiddenException(
        'Absensi hanya diperuntukkan bagi karyawan (EMPLOYEE)',
      );
    }
    const allRecaps = await this.getMonthlyRecap(month, year);
    const myRecap = allRecaps.find((item) => item.employeeId === employee.id);

    if (!myRecap) {
      throw new NotFoundException('Rekap absensi tidak ditemukan');
    }

    return myRecap;
  }
}
