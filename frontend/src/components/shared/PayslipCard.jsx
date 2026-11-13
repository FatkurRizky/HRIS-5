import { formatRupiah } from '../../lib/formatters'

function getSlipStatusMeta(status, isEstimated) {
  if (isEstimated || status === 'ESTIMASI') {
    return {
      label: 'Estimasi berjalan',
      badgeClass: 'bg-[#fef3eb] text-[#b86d1a]',
    }
  }
  if (status === 'PAID') {
    return {
      label: 'Telah dicairkan',
      badgeClass: 'bg-[#e8f7ee] text-[#1b7a43]',
    }
  }
  if (status === 'APPROVED') {
    return {
      label: 'Disetujui HR',
      badgeClass: 'bg-[#ebf3fb] text-[#285a84]',
    }
  }
  return {
    label: 'Draft HR',
    badgeClass: 'bg-stone-100 text-stone-700',
  }
}

/**
 * Kartu rincian komponen Slip Gaji (digunakan di Portal Karyawan & Portal HR).
 * Mendukung mode edit langsung (inline payroll editor) untuk HR.
 */
export default function PayslipCard({
  employeeName,
  positionName,
  nik,
  departmentName,
  baseSalary = 0,
  allowance = 0,
  overtimeHours = 0,
  overtime = 0,
  bpjs = 0,
  lateCount = 0,
  lateDeduction = 0,
  alphaCount = 0,
  alphaDeduction = 0,
  pph21 = 0,
  total = 0,
  status = 'ESTIMASI',
  isEstimated = false,
  downloadingPdf = false,
  onDownloadPdf,
  dashed = true,
  isEditing = false,
  editForm = null,
  onEditFormChange,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  savingEdit = false,
}) {
  const statusMeta = getSlipStatusMeta(status, isEstimated)

  const liveTotal =
    isEditing && editForm
      ? Math.max(
          0,
          (Number(editForm.baseSalary) || 0) +
            (Number(editForm.allowance) || 0) +
            (Number(editForm.overtime) || 0) -
            ((Number(editForm.bpjs) || 0) +
              (Number(editForm.lateDeduction) || 0) +
              (Number(editForm.alphaDeduction) || 0) +
              (Number(editForm.pph21) || 0))
        )
      : total

  const updateField = (key, value) => {
    if (!onEditFormChange || !editForm) return
    onEditFormChange({
      ...editForm,
      [key]: value,
    })
  }

  return (
    <div>
      <div
        className={`rounded-2xl p-5 mb-5 ${
          dashed
            ? 'border border-dashed border-[#dcd7cb]'
            : 'border border-stone-100 bg-stone-50/40'
        }`}
      >
        <div className="flex items-start justify-between gap-2 mb-4">
          <div>
            <div className="text-sm font-bold text-stone-900">
              {employeeName || 'Karyawan'}
            </div>
            <div className="text-xs text-stone-500">
              {positionName || 'Staff'}
              {departmentName ? ` · ${departmentName}` : ''}
              {nik && nik !== '-' ? ` · ${nik}` : ''}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onStartEdit && !isEditing && status !== 'PAID' && (
              <button
                type="button"
                onClick={onStartEdit}
                className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#0f3832] hover:bg-[#14473f] text-white transition cursor-pointer"
              >
                Edit Payroll
              </button>
            )}
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${statusMeta.badgeClass}`}
            >
              {statusMeta.label}
            </span>
          </div>
        </div>

        <div className="divide-y divide-stone-100 text-xs">
          {/* 1. Gaji Pokok */}
          <div className="py-2.5 flex justify-between items-center gap-2 text-stone-700">
            <span>Gaji pokok</span>
            {isEditing && editForm ? (
              <input
                type="number"
                min="0"
                value={editForm.baseSalary}
                onChange={(e) => updateField('baseSalary', e.target.value)}
                className="w-36 bg-white border border-stone-300 focus:border-[#0f3832] rounded-lg px-2.5 py-1 text-right font-bold text-stone-900 outline-none"
              />
            ) : (
              <span className="font-bold text-stone-900">
                {formatRupiah(baseSalary)}
              </span>
            )}
          </div>

          {/* 2. Tunjangan Tetap */}
          <div className="py-2.5 flex justify-between items-center gap-2 text-stone-700">
            <span>Tunjangan tetap</span>
            {isEditing && editForm ? (
              <input
                type="number"
                min="0"
                value={editForm.allowance}
                onChange={(e) => updateField('allowance', e.target.value)}
                className="w-36 bg-white border border-stone-300 focus:border-[#0f3832] rounded-lg px-2.5 py-1 text-right font-bold text-stone-900 outline-none"
              />
            ) : (
              <span className="font-bold text-stone-900">
                {formatRupiah(allowance)}
              </span>
            )}
          </div>

          {/* 3. Lembur */}
          <div className="py-2.5 flex justify-between items-center gap-2 text-stone-700">
            <span>Lembur ({overtimeHours} jam)</span>
            {isEditing && editForm ? (
              <input
                type="number"
                min="0"
                value={editForm.overtime}
                onChange={(e) => updateField('overtime', e.target.value)}
                className="w-36 bg-white border border-stone-300 focus:border-[#0f3832] rounded-lg px-2.5 py-1 text-right font-bold text-stone-900 outline-none"
              />
            ) : (
              <span className="font-bold text-stone-900">
                {formatRupiah(overtime)}
              </span>
            )}
          </div>

          {/* 4. BPJS Kesehatan & TK */}
          <div className="py-2.5 flex justify-between items-center gap-2 text-stone-700">
            <div className="flex flex-col">
              <span>BPJS Kesehatan &amp; TK (3%)</span>
              {isEditing && editForm && (
                <button
                  type="button"
                  onClick={() => {
                    const autoBpjs = Math.round(
                      ((Number(editForm.baseSalary) || 0) +
                        (Number(editForm.allowance) || 0)) *
                        0.03
                    )
                    updateField('bpjs', autoBpjs)
                  }}
                  className="text-[10px] font-bold text-[#0f3832] hover:underline text-left cursor-pointer"
                >
                  Hitung 3% otomatis
                </button>
              )}
            </div>
            {isEditing && editForm ? (
              <input
                type="number"
                min="0"
                value={editForm.bpjs}
                onChange={(e) => updateField('bpjs', e.target.value)}
                className="w-36 bg-white border border-stone-300 focus:border-[#c44d27] rounded-lg px-2.5 py-1 text-right font-bold text-[#c44d27] outline-none"
              />
            ) : (
              <span className="font-bold text-[#c44d27]">
                − {formatRupiah(bpjs)}
              </span>
            )}
          </div>

          {/* 5. Keterlambatan */}
          <div className="py-2.5 flex justify-between items-center gap-2 text-stone-700">
            <span>Keterlambatan ({lateCount}x)</span>
            {isEditing && editForm ? (
              <input
                type="number"
                min="0"
                value={editForm.lateDeduction}
                onChange={(e) => updateField('lateDeduction', e.target.value)}
                className="w-36 bg-white border border-stone-300 focus:border-[#c44d27] rounded-lg px-2.5 py-1 text-right font-bold text-[#c44d27] outline-none"
              />
            ) : (
              <span className="font-bold text-[#c44d27]">
                − {formatRupiah(lateDeduction)}
              </span>
            )}
          </div>

          {/* 6. Alpa */}
          <div className="py-2.5 flex justify-between items-center gap-2 text-stone-700">
            <span>Alpa ({alphaCount} hari)</span>
            {isEditing && editForm ? (
              <input
                type="number"
                min="0"
                value={editForm.alphaDeduction}
                onChange={(e) => updateField('alphaDeduction', e.target.value)}
                className="w-36 bg-white border border-stone-300 focus:border-[#c44d27] rounded-lg px-2.5 py-1 text-right font-bold text-[#c44d27] outline-none"
              />
            ) : (
              <span className="font-bold text-[#c44d27]">
                − {formatRupiah(alphaDeduction)}
              </span>
            )}
          </div>

          {/* 7. PPh 21 */}
          <div className="py-2.5 flex justify-between items-center gap-2 text-stone-700">
            <div className="flex flex-col">
              <span>PPh 21 (estimasi)</span>
              {isEditing && editForm && (
                <button
                  type="button"
                  onClick={() => {
                    const gross =
                      (Number(editForm.baseSalary) || 0) +
                      (Number(editForm.allowance) || 0) +
                      (Number(editForm.overtime) || 0)
                    const autoPph = Math.round(
                      Math.max(0, gross - 4500000) * 0.05
                    )
                    updateField('pph21', autoPph)
                  }}
                  className="text-[10px] font-bold text-[#0f3832] hover:underline text-left cursor-pointer"
                >
                  Hitung 5% PKP otomatis
                </button>
              )}
            </div>
            {isEditing && editForm ? (
              <input
                type="number"
                min="0"
                value={editForm.pph21}
                onChange={(e) => updateField('pph21', e.target.value)}
                className="w-36 bg-white border border-stone-300 focus:border-[#c44d27] rounded-lg px-2.5 py-1 text-right font-bold text-[#c44d27] outline-none"
              />
            ) : (
              <span className="font-bold text-[#c44d27]">
                − {formatRupiah(pph21)}
              </span>
            )}
          </div>

          <div className="pt-4 flex flex-col items-start">
            <span className="text-[11px] text-stone-500 font-medium">
              Diterima (Take Home Pay)
            </span>
            <span className="text-2xl md:text-3xl font-black text-stone-900 tracking-tight mt-0.5">
              {formatRupiah(liveTotal)}
            </span>
          </div>

          {isEditing && (
            <div className="pt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onCancelEdit}
                className="px-3.5 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-700 font-bold text-xs cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={onSaveEdit}
                className="px-4 py-2 rounded-xl bg-[#0f3832] hover:bg-[#14473f] text-white font-bold text-xs shadow-xs transition cursor-pointer disabled:opacity-50"
              >
                {savingEdit ? 'Menyimpan...' : 'Simpan Payroll'}
              </button>
            </div>
          )}
        </div>
      </div>

      {onDownloadPdf && (
        <button
          type="button"
          onClick={onDownloadPdf}
          disabled={downloadingPdf}
          className="w-full py-3 rounded-xl border border-[#d0cac0] hover:bg-stone-50 active:bg-stone-100 text-stone-800 font-bold text-sm transition cursor-pointer shadow-xs text-center disabled:opacity-50"
        >
          {downloadingPdf ? 'Membuat PDF Resmi...' : 'Unduh Slip Gaji (PDF)'}
        </button>
      )}
    </div>
  )
}
