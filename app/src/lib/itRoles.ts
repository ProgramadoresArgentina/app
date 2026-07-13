export const IT_ROLES = [
  'Backend',
  'Frontend',
  'Full Stack',
  'Mobile',
  'DevOps / Cloud',
  'Data Scientist',
  'Inteligencia Artificial',
  'Bases de Datos',
  'QA / Testing',
  'UX / UI',
  'Tech Lead / Líder',
  'Product Manager',
  'Reclutador',
  'Seguridad / Cybersec',
  'Founder / CTO',
  'Estudiante',
] as const;

export type ITRole = (typeof IT_ROLES)[number];

export const ARGENTINA_PROVINCES = [
  'Buenos Aires',
  'CABA',
  'Catamarca',
  'Chaco',
  'Chubut',
  'Córdoba',
  'Corrientes',
  'Entre Ríos',
  'Formosa',
  'Jujuy',
  'La Pampa',
  'La Rioja',
  'Mendoza',
  'Misiones',
  'Neuquén',
  'Río Negro',
  'Salta',
  'San Juan',
  'San Luis',
  'Santa Cruz',
  'Santa Fe',
  'Santiago del Estero',
  'Tierra del Fuego',
  'Tucumán',
  'Fuera de Argentina',
] as const;

export type ArgentinaProvince = (typeof ARGENTINA_PROVINCES)[number];

export const PROVINCE_COLORS: Record<ArgentinaProvince, string> = {
  'Buenos Aires':        '#1565C0',
  'CABA':                '#6A1B9A',
  'Catamarca':           '#E65100',
  'Chaco':               '#2E7D32',
  'Chubut':              '#00838F',
  'Córdoba':             '#283593',
  'Corrientes':          '#558B2F',
  'Entre Ríos':          '#00695C',
  'Formosa':             '#4E342E',
  'Jujuy':               '#AD1457',
  'La Pampa':            '#827717',
  'La Rioja':            '#C62828',
  'Mendoza':             '#6D4C41',
  'Misiones':            '#1B5E20',
  'Neuquén':             '#0277BD',
  'Río Negro':           '#4527A0',
  'Salta':               '#EF6C00',
  'San Juan':            '#0D47A1',
  'San Luis':            '#37474F',
  'Santa Cruz':          '#01579B',
  'Santa Fe':            '#1A237E',
  'Santiago del Estero': '#BF360C',
  'Tierra del Fuego':    '#004D40',
  'Tucumán':             '#880E4F',
  'Fuera de Argentina':  '#546E7A',
};

export function provinceColor(province: string | null | undefined): string {
  if (!province) return '#546E7A';
  return PROVINCE_COLORS[province as ArgentinaProvince] ?? '#546E7A';
}
