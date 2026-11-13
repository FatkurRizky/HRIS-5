import { useState, useMemo } from 'react'
import { formatActivityTimeWib, formatUptimeLabel } from '../../lib/adminUtils'

const FALLBACK_LOGS = [
  {
    id: 'fallback-1',
    actorEmail: 'rina@kerabat.id',
    action: 'Menyetujui payroll tahap HR',
    category: 'PAYROLL',
    level: 'INFO',
    timeLabel: '09:12',
  },
  {
    id: 'fallback-2',
    actorEmail: 'bima@kerabat.id',
    action: 'Clock in, dalam radius 200m Kampus 2 UNP',
    category: 'ATTENDANCE',
    level: 'INFO',
    timeLabel: '08:55',
  },
  {
    id: 'fallback-3',
    actorEmail: 'sari@kerabat.id',
    action: 'Menyetujui cuti Dewi Lestari',
    category: 'LEAVE',
    level: 'INFO',
    timeLabel: '08:41',
  },
  {
    id: 'fallback-4',
    actorEmail: 'sistem',
    action: 'Layanan pemantauan aktivitas real-time aktif',
    category: 'SYSTEM',
    level: 'INFO',
    timeLabel: '08:02',
  },
  {
    id: 'fallback-5',
    actorEmail: 'unknown',
    action: 'Login gagal, percobaan sandi tidak valid',
    category: 'AUTH_FAILED',
    level: 'WARN',
    ipAddress: '103.xx.xx.12',
    timeLabel: '07:30',
  },
]

const CATEGORY_FILTERS = [
  { id: 'ALL', label: 'Semua' },
  { id: 'SECURITY', label: 'Keamanan & Akses' },
  { id: 'OPERATIONAL', label: 'Absensi & Cuti' },
  { id: 'PAYROLL_HR', label: 'Payroll & SDM' },
]

function matchesFilter(category, filterId) {
  if (filterId === 'ALL') return true
  const cat = String(category || 'SYSTEM').toUpperCase()
  if (filterId === 'SECURITY') {
    return cat === 'AUTH' || cat === 'AUTH_FAILED' || cat === 'RBAC'
  }
  if (filterId === 'OPERATIONAL') {
    return cat === 'ATTENDANCE' || cat === 'LEAVE'
  }
  if (filterId === 'PAYROLL_HR') {
    return (
      cat === 'PAYROLL' ||
      cat === 'EMPLOYEE' ||
      cat === 'CONFIG' ||
      cat === 'SYSTEM'
    )
  }
  return true
}

function getCategoryBadgeStyle(category, level) {
  const cat = String(category || 'SYSTEM').toUpperCase()
  if (cat === 'AUTH_FAILED' || level === 'ERROR') {
    return 'bg-rose-950/70 text-rose-300 border-rose-800/80'
  }
  if (cat === 'RBAC' || cat === 'CONFIG' || level === 'WARN') {
    return 'bg-amber-950/70 text-amber-300 border-amber-800/80'
  }
  if (cat === 'ATTENDANCE' || cat === 'LEAVE') {
    return 'bg-emerald-950/70 text-emerald-300 border-emerald-800/80'
  }
  if (cat === 'PAYROLL' || cat === 'EMPLOYEE') {
    return 'bg-blue-950/70 text-blue-300 border-blue-800/80'
  }
  return 'bg-purple-950/70 text-purple-300 border-purple-800/80'
}

/**
 * Tab 1 Portal SuperAdmin: Ikhtisar metrik sistem, log aktivitas real-time (Audit Trail), & distribusi peran (Page 14 desain_UI.pdf).
 */
export default function AdminIkhtisarTab({
  totalUsersCount,
  usersList = [],
  dashboardStats = null,
  activityLogs = [],
  streamConnected = false,
  onRefreshDashboard,
}) {
  const [categoryFilter, setCategoryFilter] = useState('ALL')

  const displayTotal = dashboardStats?.totalUsers ?? (totalUsersCount || 0)
  const newUsersThisMonth = dashboardStats?.newUsersThisMonth ?? 3
  const activeSessions = dashboardStats?.activeSessions ?? 1
  const failedLogins24h = dashboardStats?.failedLogins24h ?? 0
  const failedUniqueIps = dashboardStats?.failedLoginUniqueIps24h ?? 0
  const uptimeDisplay =
    dashboardStats?.uptimeSeconds !== undefined
      ? formatUptimeLabel(dashboardStats.uptimeSeconds)
      : '99,98%'

  const logsToDisplay = useMemo(() => {
    const source =
      Array.isArray(activityLogs) && activityLogs.length > 0
        ? activityLogs
        : FALLBACK_LOGS
    return source.filter((item) => matchesFilter(item.category, categoryFilter))
  }, [activityLogs, categoryFilter])

  const roleSummary = useMemo(() => {
    const dist = dashboardStats?.roleDistribution
    const counts = dist
      ? {
          Employee: dist.EMPLOYEE ?? 0,
          Manager: dist.MANAGER ?? 0,
          HR: dist.HR ?? 0,
          SuperAdmin: dist.SUPER_ADMIN ?? 0,
        }
      : {
          Employee: usersList.filter((u) => u.role === 'Employee').length,
          Manager: usersList.filter((u) => u.role === 'Manager').length,
          HR: usersList.filter((u) => u.role === 'HR').length,
          SuperAdmin: usersList.filter((u) => u.role === 'SuperAdmin').length,
        }

    const total = Math.max(
      1,
      counts.Employee + counts.Manager + counts.HR + counts.SuperAdmin
    )

    return [
      {
        role: 'Employee',
        count: counts.Employee,
        pct: Math.max(4, Math.round((counts.Employee / total) * 100)),
      },
      {
        role: 'Manager',
        count: counts.Manager,
        pct: Math.max(4, Math.round((counts.Manager / total) * 100)),
      },
      {
        role: 'HR',
        count: counts.HR,
        pct: Math.max(4, Math.round((counts.HR / total) * 100)),
      },
      {
        role: 'SuperAdmin',
        count: counts.SuperAdmin,
        pct: Math.max(4, Math.round((counts.SuperAdmin / total) * 100)),
      },
    ]
  }, [dashboardStats, usersList])

  return (
    <div className="flex flex-col gap-6">
      {/* 4 Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#a78bfa] text-[#1e1b4b] rounded-2xl p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="text-3xl font-black mb-1">{displayTotal}</div>
            <div className="text-xs font-bold text-[#1e1b4b]/80">
              Pengguna terdaftar
            </div>
          </div>
          <div className="mt-3">
            <span className="bg-white/30 text-[#1e1b4b] px-2 py-0.5 rounded-md text-[11px] font-extrabold">
              +{newUsersThisMonth} bulan ini
            </span>
          </div>
        </div>

        <div className="bg-[#111827] border border-gray-800 rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div className="text-3xl font-black text-white mb-1">
              {activeSessions}
            </div>
            <div className="text-xs text-stone-400 font-medium">Sesi aktif</div>
          </div>
          <div className="mt-3">
            <span className="bg-blue-950/60 text-blue-400 border border-blue-800 px-2 py-0.5 rounded-md text-[11px] font-bold">
              Window JWT 2 jam
            </span>
          </div>
        </div>

        <div className="bg-[#111827] border border-gray-800 rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div className="text-3xl font-black text-white mb-1">
              {failedLogins24h}
            </div>
            <div className="text-xs text-stone-400 font-medium">
              Login gagal 24 jam
            </div>
          </div>
          <div className="mt-3">
            <span className="bg-amber-950/60 text-amber-400 border border-amber-800 px-2 py-0.5 rounded-md text-[11px] font-bold">
              {failedUniqueIps} dari IP unik
            </span>
          </div>
        </div>

        <div className="bg-[#111827] border border-gray-800 rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div className="text-3xl font-black text-white mb-1">
              {uptimeDisplay}
            </div>
            <div className="text-xs text-stone-400 font-medium">
              Uptime server
            </div>
          </div>
          <div className="mt-3">
            <span className="bg-emerald-950/60 text-emerald-400 border border-emerald-800 px-2 py-0.5 rounded-md text-[11px] font-bold">
              {streamConnected ? 'Real-time SSE Aktif' : 'Normal'}
            </span>
          </div>
        </div>
      </div>

      {/* Row 2: Log Aktivitas & Distribusi Peran */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-[#111827] border border-gray-800 rounded-2xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
            <div>
              <h3 className="text-sm font-bold text-white">
                Log aktivitas (Audit Trail)
              </h3>
              <p className="text-[11px] text-stone-400 mt-0.5">
                Rekaman keamanan login, absensi GPS, persetujuan cuti, payroll,
                dan perubahan hak akses
              </p>
            </div>
            {onRefreshDashboard && (
              <button
                type="button"
                onClick={onRefreshDashboard}
                className="px-2.5 py-1 rounded-lg bg-gray-800 hover:bg-gray-700 text-stone-300 text-[11px] font-semibold transition cursor-pointer"
              >
                Muat ulang
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap mb-4">
            {CATEGORY_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setCategoryFilter(f.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  categoryFilter === f.id
                    ? 'bg-[#a78bfa] text-[#1e1b4b]'
                    : 'bg-gray-900 text-stone-400 hover:text-white border border-gray-800'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="space-y-3 font-mono text-xs max-h-80 overflow-y-auto pr-1">
            {logsToDisplay.length === 0 ? (
              <div className="text-stone-500 py-6 text-center font-sans">
                Belum ada log aktivitas pada kategori ini.
              </div>
            ) : (
              logsToDisplay.map((log) => {
                const timeText =
                  log.timeLabel || formatActivityTimeWib(log.createdAt)
                const isDanger =
                  log.category === 'AUTH_FAILED' ||
                  log.level === 'WARN' ||
                  log.level === 'ERROR'
                return (
                  <div
                    key={log.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 py-2 border-b border-gray-800/70 last:border-b-0"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-stone-500 shrink-0">{timeText}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold border shrink-0 ${getCategoryBadgeStyle(
                          log.category,
                          log.level
                        )}`}
                      >
                        {log.category || 'SYSTEM'}
                      </span>
                      <span className="text-stone-300 truncate font-semibold">
                        {log.actorEmail}
                      </span>
                    </div>
                    <div
                      className={`sm:text-right break-words ${
                        isDanger ? 'text-rose-400' : 'text-stone-300'
                      }`}
                    >
                      <span>{log.action}</span>
                      {log.ipAddress && (
                        <span className="text-stone-500 ml-1.5 text-[11px]">
                          [IP: {log.ipAddress}]
                        </span>
                      )}
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>

        <div className="bg-[#111827] border border-gray-800 rounded-2xl p-6">
          <h3 className="text-sm font-bold text-white mb-6">
            Distribusi peran
          </h3>
          <div className="space-y-5 text-xs">
            {roleSummary.map((item) => (
              <div key={item.role}>
                <div className="flex justify-between mb-1 text-stone-300">
                  <span>{item.role}</span>
                  <span className="font-bold">{item.count}</span>
                </div>
                <div className="w-full bg-gray-800 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-[#a78bfa] h-full transition-all duration-300"
                    style={{ width: `${item.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
