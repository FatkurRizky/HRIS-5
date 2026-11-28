import { describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import HRPortal from '../HRPortal'
import HRBerandaTab from './HRBerandaTab'
import HRKaryawanTab from './HRKaryawanTab'
import HROrgTreePanel from './HROrgTreePanel'
import HRMasterOrgPanel from './HRMasterOrgPanel'
import HRAbsensiTab from './HRAbsensiTab'
import HRCutiTab from './HRCutiTab'
import HRPayrollTab from './HRPayrollTab'

vi.mock('../../lib/api', () => ({
  default: {
    get: vi.fn().mockResolvedValue({ data: [] }),
    post: vi.fn().mockResolvedValue({ data: {} }),
    patch: vi.fn().mockResolvedValue({ data: {} }),
    delete: vi.fn().mockResolvedValue({ data: {} }),
  },
}))

const SAMPLE_EMPLOYEES = [
  {
    id: 'uuid-mgr-1',
    init: 'SU',
    bg: 'bg-[#0f3832]',
    name: 'Sari Utami',
    email: 'manager@kerabat.id',
    nik: 'KRB-0001',
    role: 'Engineering Manager',
    dept: 'Engineering',
    status: 'Tetap',
    statusRaw: 'TETAP',
    userRole: 'MANAGER',
    managerId: null,
    contractEndDate: null,
    contractExpiringWarning: false,
  },
  {
    id: 'uuid-emp-1',
    init: 'BP',
    bg: 'bg-[#1a365d]',
    name: 'Bima Pratama',
    email: 'bima@kerabat.id',
    nik: 'KRB-0002',
    role: 'Backend Developer',
    dept: 'Engineering',
    status: 'Kontrak',
    statusRaw: 'KONTRAK',
    userRole: 'EMPLOYEE',
    managerId: 'uuid-mgr-1',
    contractEndDate: '2026-12-15',
    daysUntilContractEnd: 16,
    contractExpiringWarning: true,
  },
  {
    id: 'uuid-emp-2',
    init: 'TK',
    bg: 'bg-[#b86d1a]',
    name: 'Tes Karyawan Baru',
    email: 'baru@kerabat.id',
    nik: 'KRB-0003',
    role: 'QA Tester',
    dept: 'Engineering',
    status: 'Probation',
    statusRaw: 'PROBATION',
    userRole: 'EMPLOYEE',
    managerId: null,
    contractEndDate: null,
    contractExpiringWarning: false,
  },
]

const SAMPLE_DEPARTMENTS = [
  { id: 'dept-1', name: 'Engineering', description: 'Tim pengembangan produk' },
  { id: 'dept-2', name: 'HR', description: 'Sumber daya manusia' },
]

const SAMPLE_POSITIONS = [
  { id: 'pos-1', name: 'Backend Developer', baseSalary: 10000000 },
  { id: 'pos-2', name: 'QA Tester', baseSalary: 8000000 },
]

describe('Halaman HR (HRPortal & Tabs)', () => {
  it('merender navigasi 5 tab utama dan profil HR pada HRPortal', () => {
    const html = renderToStaticMarkup(
      createElement(HRPortal, {
        currentUser: { name: 'Rina Kusuma', email: 'hr@kerabat.id', role: 'HR' },
        onLogout: vi.fn(),
      })
    )

    expect(html).toContain('Rina Kusuma')
    expect(html).toContain('Beranda')
    expect(html).toContain('Karyawan')
    expect(html).toContain('Rekap Absensi')
    expect(html).toContain('Cuti')
    expect(html).toContain('Payroll')
  })

  it('merender statistik ringkasan pada HRBerandaTab', () => {
    const html = renderToStaticMarkup(
      createElement(HRBerandaTab, {
        hrName: 'Rina Kusuma',
        currentTime: '08:15',
        currentDateStr: 'Minggu, 29 November 2026',
        employeesCount: 5,
        pendingQueueCount: 3,
      })
    )

    expect(html).toContain('Selamat bertugas, Rina Kusuma')
    expect(html).toContain('08:15')
    expect(html).toContain('142') // 137 + 5
    expect(html).toContain('3 menunggu persetujuan')
    expect(html).toContain('Komposisi karyawan')
  })

  it('merender direktori karyawan, statistik status, dan tidak menampilkan NIK pada HRKaryawanTab', () => {
    const html = renderToStaticMarkup(
      createElement(HRKaryawanTab, {
        employees: SAMPLE_EMPLOYEES,
        departments: SAMPLE_DEPARTMENTS,
        positions: SAMPLE_POSITIONS,
        ensureToken: vi.fn(),
        onOpenAddModal: vi.fn(),
        onEditEmployee: vi.fn(),
        onDeleteEmployee: vi.fn(),
        onAssignManager: vi.fn(),
        onRefreshMaster: vi.fn(),
        showToast: vi.fn(),
      })
    )

    expect(html).toContain('Direktori &amp; Kontrak')
    expect(html).toContain('Jabatan &amp; Departemen')
    expect(html).toContain('Struktur Organisasi')
    expect(html).toContain('Sari Utami')
    expect(html).toContain('Bima Pratama')
    expect(html).toContain('Tes Karyawan Baru')
    expect(html).toContain('Masa Probation')
    expect(html).not.toContain('Nama &amp; NIK')
    expect(html).not.toContain('KRB-0001')
    expect(html).not.toContain('KRB-0002')
  })

  it('merender hierarki Manager -> Bawahan dan karyawan tanpa atasan pada HROrgTreePanel', () => {
    const html = renderToStaticMarkup(
      createElement(HROrgTreePanel, {
        employees: SAMPLE_EMPLOYEES,
        departments: SAMPLE_DEPARTMENTS,
        ensureToken: vi.fn(),
        onAssignManager: vi.fn(),
        showToast: vi.fn(),
      })
    )

    expect(html).toContain('Peta Struktur Organisasi')
    expect(html).toContain('Sari Utami')
    expect(html).toContain('Bima Pratama')
    expect(html).toContain('Tes Karyawan Baru')
    expect(html).toContain('Departemen Engineering')
  })

  it('merender panel CRUD Jabatan dan Departemen pada HRMasterOrgPanel', () => {
    const html = renderToStaticMarkup(
      createElement(HRMasterOrgPanel, {
        positions: SAMPLE_POSITIONS,
        departments: SAMPLE_DEPARTMENTS,
        ensureToken: vi.fn(),
        onRefreshMaster: vi.fn(),
        showToast: vi.fn(),
      })
    )

    expect(html).toContain('Manajemen Jabatan (Position)')
    expect(html).toContain('Backend Developer')
    expect(html).toContain('QA Tester')
    expect(html).toContain('Engineering')
    expect(html).toContain('Tim pengembangan produk')
  })

  it('merender tabel rekap bulanan (jam kerja & lembur) dan riwayat harian pada HRAbsensiTab', () => {
    const html = renderToStaticMarkup(
      createElement(HRAbsensiTab, {
        ensureToken: vi.fn(),
      })
    )

    expect(html).toContain('Rekapitulasi &amp; Riwayat Absensi')
    expect(html).toContain('Jam Kerja')
    expect(html).toContain('Lembur (jam)')
    expect(html).toContain('Potongan telat')
    expect(html).toContain('Unduh CSV')
    expect(html).toContain('Riwayat kehadiran harian karyawan')
    expect(html).toContain('Waktu Masuk')
    expect(html).toContain('Waktu Pulang')
  })

  it('merender antrean persetujuan Layer 2 kosong dan terisi pada HRCutiTab', () => {
    const emptyHtml = renderToStaticMarkup(
      createElement(HRCutiTab, {
        hrLeaveQueue: [],
        ensureToken: vi.fn(),
        onRefreshQueue: vi.fn(),
        showToast: vi.fn(),
      })
    )
    expect(emptyHtml).toContain('Tidak ada pengajuan yang menunggu persetujuan HR.')

    const queuedHtml = renderToStaticMarkup(
      createElement(HRCutiTab, {
        hrLeaveQueue: [
          {
            id: 'lv-1',
            type: 'CUTI',
            workDays: 12,
            startDate: '2026-12-01T00:00:00.000Z',
            endDate: '2026-12-16T00:00:00.000Z',
            employee: { user: { name: 'Bima Pratama' } },
          },
        ],
        ensureToken: vi.fn(),
        onRefreshQueue: vi.fn(),
        showToast: vi.fn(),
      })
    )
    expect(queuedHtml).toContain('Bima Pratama')
    expect(queuedHtml).toContain('Cuti tahunan, 12 hari kerja')
    expect(queuedHtml).toContain('Disetujui Manager')
    expect(queuedHtml).toContain('Setujui final')
    expect(queuedHtml).toContain('Tolak')
  })

  it('merender halaman Payroll HR beserta kontrol periode dan aksi', () => {
    const html = renderToStaticMarkup(
      createElement(HRPayrollTab, {
        ensureToken: vi.fn(),
        onRefreshEmployees: vi.fn(),
        showToast: vi.fn(),
      })
    )

    expect(html).toContain('Payroll')
    expect(html).toContain('Hitung ulang')
  })
})
