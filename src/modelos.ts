/** Los proveedores y modelos que publica el servidor en /api/health (sin claves). */
export type ProvPublico = { id: string; nombre: string; modelos: string[] }

/** El modelo guardado si el servidor aún lo tiene; si no, '' (el de por defecto del servidor). */
export const modeloVigente = (guardado: string, provs: ProvPublico[]) => (provs.some((p) => p.modelos.includes(guardado)) ? guardado : '')
