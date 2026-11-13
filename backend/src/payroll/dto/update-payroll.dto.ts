import { IsInt, IsOptional, Min } from 'class-validator';

export class UpdatePayrollDto {
  @IsOptional()
  @IsInt()
  @Min(0, { message: 'Gaji pokok tidak boleh negatif' })
  baseSalary?: number;

  @IsOptional()
  @IsInt()
  @Min(0, { message: 'Tunjangan tidak boleh negatif' })
  allowance?: number;

  @IsOptional()
  @IsInt()
  @Min(0, { message: 'Nominal lembur tidak boleh negatif' })
  overtime?: number;

  @IsOptional()
  @IsInt()
  @Min(0, { message: 'Potongan BPJS tidak boleh negatif' })
  bpjs?: number;

  @IsOptional()
  @IsInt()
  @Min(0, { message: 'Potongan keterlambatan tidak boleh negatif' })
  lateDeduction?: number;

  @IsOptional()
  @IsInt()
  @Min(0, { message: 'Potongan alpa tidak boleh negatif' })
  alphaDeduction?: number;

  @IsOptional()
  @IsInt()
  @Min(0, { message: 'Total potongan tidak boleh negatif' })
  deductions?: number;

  @IsOptional()
  @IsInt()
  @Min(0, { message: 'PPh 21 tidak boleh negatif' })
  pph21?: number;

  @IsOptional()
  @IsInt()
  @Min(0, { message: 'Tarif lembur tidak boleh negatif' })
  overtimeRate?: number;
}
