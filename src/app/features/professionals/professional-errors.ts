import { HttpErrorResponse } from '@angular/common/http';
import { ApiError } from '../../core/http/api-error';

export function professionalErrorMessage(error: unknown, ownProfile = false): string {
  const response = error instanceof ApiError ? error.response : error instanceof HttpErrorResponse ? error : null;
  if (!response) return 'No pudimos completar la solicitud. Inténtalo de nuevo.';
  if (response.status === 403) return 'No tienes permisos para realizar esta acción.';
  if (response.status === 404) return ownProfile
    ? 'No encontramos tu perfil profesional en este negocio. Contacta al administrador.'
    : 'El recurso ya no está disponible en este negocio.';
  if (response.status === 429) return 'Demasiadas solicitudes. Espera un momento antes de reintentar.';
  if (response.status === 0 || response.status >= 500) return 'No pudimos conectar con el servicio. Antes de reintentar, comprueba si el cambio se guardó.';
  const body: unknown = response.error;
  if (body && typeof body === 'object') {
    const data = body as Record<string, unknown>;
    if (data['code'] === 'invitation_already_pending') return 'Ya existe una invitación pendiente para este correo.';
    if (data['code'] === 'invitation_not_resendable') return 'Esta invitación ya no puede reenviarse. Si venció, crea una nueva.';
    if (data['code'] === 'membership_already_active') return 'Este correo ya pertenece al negocio.';
    if (data['code'] === 'availability_time_does_not_exist') return 'Una hora no existe en la zona horaria del negocio por el cambio de horario. Elige otra hora.';
    if (data['code'] === 'business_time_zone_missing' || data['code'] === 'business_time_zone_invalid') return 'Configura una zona horaria válida para el negocio antes de gestionar la disponibilidad.';
    if (typeof data['detail'] === 'string' && data['detail']) return data['detail'];
  }
  return 'No pudimos completar la solicitud. Comprueba los datos e inténtalo de nuevo.';
}
