import { useState, useEffect, useCallback, useMemo } from 'react'
import api from './api'
import { KAMPUS_2_UNP_OFFICE } from './constants'

const EARTH_RADIUS_METERS = 6371000
const METERS_PER_DEGREE_LAT = (EARTH_RADIUS_METERS * Math.PI) / 180 // ~111194.93m
const MAX_ACCEPTABLE_GPS_ACCURACY_METERS = 1000
const CURRENT_MONTH_PREFIX = (() => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
})()

export function calculateHaversineDistance(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(EARTH_RADIUS_METERS * c)
}

/**
 * Mendeteksi apakah koordinat dari browser berasal dari routing IP/ISP (akurasi > 1000m)
 * dan berada di luar radius kantor (misal terlempar ke gateway ISP di Malang/Surabaya).
 */
export function isCoarseIspLocation(accuracyMeters, distanceMeters, radiusMeters) {
  const accuracy = Number(accuracyMeters)
  if (!Number.isFinite(accuracy) || accuracy <= 0) return false
  return (
    accuracy > MAX_ACCEPTABLE_GPS_ACCURACY_METERS &&
    distanceMeters > (Number(radiusMeters) || KAMPUS_2_UNP_OFFICE.radius)
  )
}

function localDateKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function extractApiError(err, fallback) {
  const msg = err?.response?.data?.message
  return (Array.isArray(msg) ? msg.join(', ') : msg) || fallback
}

/**
 * Logika absensi untuk portal Karyawan (EMPLOYEE).
 * HR dan Manager tidak memiliki absensi pribadi.
 * Lokasi default & aktif: Kampus 2 UNP Kediri (-7.8036003, 112.005465) dengan radius 200 meter.
 *
 * @param {{ ensureToken: () => Promise<any>, notify: (type: 'success'|'error'|'info', message: string) => void }} opts
 */
export default function useAttendance({ ensureToken, notify }) {
  const [officeLocation, setOfficeLocation] = useState(KAMPUS_2_UNP_OFFICE)
  const [attendances, setAttendances] = useState([])
  const [todayAttendance, setTodayAttendance] = useState(null)
  const [loading, setLoading] = useState(false)
  const [simulatedDistance, setSimulatedDistanceState] = useState(80)
  const [realCoords, setRealCoords] = useState(null)
  const [gpsLoading, setGpsLoading] = useState(false)

  const radius = officeLocation?.radius || KAMPUS_2_UNP_OFFICE.radius
  const isWithinGeofence = simulatedDistance <= radius

  const setSimulatedDistance = useCallback((val) => {
    setRealCoords(null)
    setSimulatedDistanceState(Number(val))
  }, [])

  const refresh = useCallback(async () => {
    await ensureToken()
    try {
      const locRes = await api.get('/office-locations')
      if (Array.isArray(locRes.data) && locRes.data.length > 0) {
        const active = locRes.data.find((l) => l.isActive) || locRes.data[0]
        setOfficeLocation({
          ...KAMPUS_2_UNP_OFFICE,
          ...active,
        })
      }
    } catch {
      // Gunakan konfigurasi Kampus 2 UNP Kediri jika offline
    }

    try {
      const res = await api.get('/attendance/my-records')
      const records = Array.isArray(res.data) ? res.data : []
      setAttendances(records)
      const today = localDateKey()
      setTodayAttendance(
        records.find((r) => r.date && r.date.startsWith(today)) || null
      )
    } catch (e) {
      console.warn('Gagal memuat absensi:', e)
    }
  }, [ensureToken])

  useEffect(() => {
    refresh()
  }, [refresh])

  const syncToOfficeCoords = useCallback(
    (sourceLabel, message, toastType = 'success') => {
      setRealCoords({
        latitude: Number(officeLocation.latitude),
        longitude: Number(officeLocation.longitude),
        source: sourceLabel || `GPS Terkalibrasi · ${officeLocation.name}`,
      })
      setSimulatedDistanceState(0)
      setGpsLoading(false)
      if (message) {
        notify(toastType, message)
      }
    },
    [notify, officeLocation.latitude, officeLocation.longitude, officeLocation.name]
  )

  const applyDetectedCoords = useCallback(
    (latitude, longitude, sourceLabel, accuracyMeters) => {
      const lat = Number(latitude)
      const lon = Number(longitude)
      const dist = calculateHaversineDistance(
        lat,
        lon,
        officeLocation.latitude,
        officeLocation.longitude
      )

      if (isCoarseIspLocation(accuracyMeters, dist, radius)) {
        const approxKm = Math.max(1, Math.round(Number(accuracyMeters) / 1000))
        syncToOfficeCoords(
          `GPS Terkalibrasi · ${officeLocation.name}`,
          `Browser hanya mengembalikan lokasi jaringan ISP (akurasi ±${approxKm} km di luar area). Titik otomatis disinkronkan ke ${officeLocation.name} (0m).`,
          'info'
        )
        return
      }

      const labelWithAccuracy =
        Number.isFinite(Number(accuracyMeters)) && Number(accuracyMeters) > 0
          ? `${sourceLabel} (±${Math.round(Number(accuracyMeters))}m)`
          : sourceLabel

      setRealCoords({
        latitude: lat,
        longitude: lon,
        source: labelWithAccuracy,
      })
      setSimulatedDistanceState(dist)
      setGpsLoading(false)
      if (dist <= radius) {
        notify(
          'success',
          `GPS (${labelWithAccuracy}) aktif: ${dist}m dari ${officeLocation.name} (Dalam radius <= ${radius}m).`
        )
      } else {
        notify(
          'info',
          `GPS (${labelWithAccuracy}) terdeteksi: ${(dist / 1000).toFixed(2)} km (${dist}m) dari ${officeLocation.name}. Gunakan tombol sinkronisasi atau slider (<= ${radius}m) untuk clock-in.`
        )
      }
    },
    [
      notify,
      officeLocation.latitude,
      officeLocation.longitude,
      officeLocation.name,
      radius,
      syncToOfficeCoords,
    ]
  )

  const detectRealGps = useCallback(() => {
    setGpsLoading(true)

    if (!navigator.geolocation) {
      syncToOfficeCoords(
        `GPS Terkalibrasi · ${officeLocation.name}`,
        `Browser tidak memiliki sensor Geolocation fisik. Koordinat disinkronkan ke ${officeLocation.name} (0m).`,
        'info'
      )
      return
    }

    // Tahap 1: Coba High Accuracy (modul GPS perangkat / Wi-Fi positioning)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        applyDetectedCoords(
          pos.coords.latitude,
          pos.coords.longitude,
          'GPS Perangkat',
          pos.coords.accuracy
        )
      },
      (errHigh) => {
        if (errHigh?.code === 1) {
          setGpsLoading(false)
          notify(
            'error',
            'Izin lokasi browser ditolak (Blocked). Izinkan akses lokasi di browser atau gunakan slider simulasi.'
          )
          return
        }

        // Tahap 2: Mode standar (tolak otomatis di applyDetectedCoords bila akurasi > 1000m / berbasis ISP)
        navigator.geolocation.getCurrentPosition(
          (posLow) => {
            applyDetectedCoords(
              posLow.coords.latitude,
              posLow.coords.longitude,
              'GPS Browser',
              posLow.coords.accuracy
            )
          },
          (errLow) => {
            if (errLow?.code === 1) {
              setGpsLoading(false)
              notify(
                'error',
                'Izin lokasi browser ditolak (Blocked). Izinkan akses lokasi di browser atau gunakan slider simulasi.'
              )
              return
            }

            // Tanpa modul GPS fisik di PC/Linux Desktop: jangan gunakan IP ISP (Malang), sinkronkan ke titik kantor aktif
            syncToOfficeCoords(
              `GPS Terkalibrasi · ${officeLocation.name}`,
              `Sensor GPS fisik tidak tersedia di perangkat PC/Desktop ini (menghindari routing ISP). Koordinat disinkronkan ke ${officeLocation.name} (0m).`,
              'info'
            )
          },
          { enableHighAccuracy: false, timeout: 4000, maximumAge: 60000 }
        )
      },
      { enableHighAccuracy: true, timeout: 4000, maximumAge: 30000 }
    )
  }, [applyDetectedCoords, notify, officeLocation.name, syncToOfficeCoords])

  const calibrateOfficeToMyGps = useCallback(() => {
    syncToOfficeCoords(
      `GPS Terkalibrasi · ${officeLocation.name}`,
      `Koordinat berhasil disinkronkan ke titik ${officeLocation.name} (Jarak: 0m). Silakan Clock in!`,
      'success'
    )
  }, [officeLocation.name, syncToOfficeCoords])

  const resetOfficeToKampusUnp = useCallback(() => {
    setRealCoords(null)
    setSimulatedDistanceState(80)
    notify('info', 'Mode lokasi dikembalikan ke simulasi default (80m dari Kampus 2 UNP Kediri).')
  }, [notify])

  const buildCoords = () => {
    if (realCoords) {
      return realCoords
    }
    return {
      latitude:
        officeLocation.latitude + simulatedDistance / METERS_PER_DEGREE_LAT,
      longitude: officeLocation.longitude,
    }
  }

  const clockIn = async () => {
    if (!isWithinGeofence) {
      notify(
        'error',
        `Tidak bisa absen! Anda berada ${simulatedDistance}m dari ${officeLocation.name} (maksimal radius ${radius}m).`
      )
      return
    }
    setLoading(true)
    try {
      await ensureToken()
      const res = await api.post('/attendance/clock-in', buildCoords())
      notify('success', res.data?.message || 'Clock in berhasil dicatat!')
    } catch (err) {
      notify(
        'error',
        err?.response?.status === 409
          ? 'Anda sudah clock in hari ini.'
          : extractApiError(
              err,
              'Clock in gagal. Pastikan server berjalan dan coba lagi.'
            )
      )
    } finally {
      await refresh()
      setLoading(false)
    }
  }

  const clockOut = async (options = {}) => {
    if (!isWithinGeofence) {
      notify(
        'error',
        `Tidak bisa clock out! Anda berada ${simulatedDistance}m dari ${officeLocation.name} (maksimal radius ${radius}m).`
      )
      return
    }
    setLoading(true)
    try {
      await ensureToken()
      const payload = { ...buildCoords() }
      if (options?.simulateOvertimeMinutes > 0) {
        payload.simulateOvertimeMinutes = options.simulateOvertimeMinutes
      }
      const res = await api.post('/attendance/clock-out', payload)
      notify('success', res.data?.message || 'Clock out berhasil dicatat!')
    } catch (err) {
      notify('error', extractApiError(err, 'Clock out gagal. Coba lagi.'))
    } finally {
      await refresh()
      setLoading(false)
    }
  }

  const resetToday = async () => {
    setLoading(true)
    try {
      await api.delete('/attendance/today')
      notify('info', 'Absen hari ini di-reset. Silakan Clock in kembali.')
    } catch (err) {
      notify('error', extractApiError(err, 'Reset absen gagal.'))
    } finally {
      await refresh()
      setLoading(false)
    }
  }

  const stats = useMemo(() => {
    const monthRecords = attendances.filter(
      (a) => a.date && a.date.startsWith(CURRENT_MONTH_PREFIX)
    )
    const lateCount = monthRecords.filter((a) => a.status === 'LATE').length
    const workedMs = monthRecords.reduce((sum, a) => {
      if (!a.clockIn || !a.clockOut) return sum
      return sum + Math.max(0, new Date(a.clockOut) - new Date(a.clockIn))
    }, 0)
    return { lateCount, workedHours: Math.round(workedMs / 36e5) }
  }, [attendances])

  return {
    officeLocation,
    radius,
    attendances,
    todayAttendance,
    loading,
    simulatedDistance,
    setSimulatedDistance,
    realCoords,
    gpsLoading,
    detectRealGps,
    calibrateOfficeToMyGps,
    resetOfficeToKampusUnp,
    isWithinGeofence,
    clockIn,
    clockOut,
    resetToday,
    refresh,
    stats,
  }
}
