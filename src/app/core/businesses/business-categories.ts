export const BUSINESS_CATEGORIES = [
  {
    id: 'BeautyAndAesthetics',
    label: 'Belleza y estética',
    description: 'Barberías, peluquerías, uñas y centros de estética.',
    icon: '✳',
  },
  {
    id: 'HealthAndWellness',
    label: 'Salud y bienestar',
    description: 'Consultas, psicología, terapias y bienestar.',
    icon: '♡',
  },
  {
    id: 'SportsAndFitness',
    label: 'Deporte y fitness',
    description: 'Entrenamiento personal, gimnasios y actividades.',
    icon: '↗',
  },
  {
    id: 'ProfessionalServices',
    label: 'Servicios profesionales',
    description: 'Asesorías, consultoría y servicios independientes.',
    icon: '⌘',
  },
  {
    id: 'Education',
    label: 'Educación',
    description: 'Clases particulares, formación y tutorías.',
    icon: '▤',
  },
  {
    id: 'Automotive',
    label: 'Automotriz',
    description: 'Talleres, mantención y servicios automotrices.',
    icon: '◉',
  },
  {
    id: 'Pets',
    label: 'Mascotas',
    description: 'Veterinarias, peluquería canina y cuidado animal.',
    icon: '⌂',
  },
  {
    id: 'OtherServices',
    label: 'Otros servicios',
    description: 'Una actividad que no aparece en las categorías anteriores.',
    icon: '＋',
  },
] as const;

export type TenantCategory = (typeof BUSINESS_CATEGORIES)[number]['id'];

export function categoryLabel(category: string | null): string {
  if (!category) return 'Área por completar';
  return BUSINESS_CATEGORIES.find((item) => item.id === category)?.label ?? 'Área por completar';
}

export function categoryIcon(category: string | null): string {
  return BUSINESS_CATEGORIES.find((item) => item.id === category)?.icon ?? '✳';
}
