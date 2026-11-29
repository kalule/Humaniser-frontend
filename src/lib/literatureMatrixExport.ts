import { literatureMatrixApi } from '../api/literatureMatrix'
import { downloadBlob } from './utils'
import type { Matrix } from './literatureMatrix'

export const EXPORT_FORMATS = [
  { format: 'xlsx', label: 'Excel (.xlsx)' },
  { format: 'csv', label: 'CSV (.csv)' },
  { format: 'docx', label: 'Word report (.docx)' },
] as const

/** Downloads the matrix (or just the named studies) in one format: the visible columns, with each value's evidence status, its passage and the DOI. */
export async function downloadMatrixExport(matrix: Matrix, format: string, studyIds: string[]): Promise<void> {
  const blob = await literatureMatrixApi.export(matrix.id, format, studyIds)
  downloadBlob(blob, `${matrix.name.replace(/[\\/:*?"<>|]/g, '-').slice(0, 80)} - literature matrix.${format}`)
}
