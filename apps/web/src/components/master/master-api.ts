import { ApiError } from '@knazawy/api-client';
import type { ItemInput, LocationInput, SupplierInput } from '@knazawy/api-client';
import { SESSION_CLIENT_HEADER } from '@knazawy/shared';
import type { ItemRecord, LocationRecord, SupplierRecord } from '@knazawy/shared';

/**
 * Item, supplier and location calls the shared API client does not carry yet: the archived list
 * and the edit (PATCH) the API already serves. They send the same cookie and app header as the
 * client. Move these into @knazawy/api-client when it is next open for changes.
 */
async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers = new Headers({ Accept: 'application/json', [SESSION_CLIENT_HEADER]: 'staff' });
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await fetch(path, {
    method,
    headers,
    credentials: 'include',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    let message = `The request failed (${response.status}).`;
    try {
      const payload = (await response.json()) as { message?: string | string[] };
      if (typeof payload.message === 'string') message = payload.message;
      else if (Array.isArray(payload.message)) message = payload.message.join(' ');
    } catch {
      // Keep the plain message.
    }
    throw new ApiError(response.status, message);
  }
  return (await response.json()) as T;
}

export const masterApi = {
  listItems: () => send<ItemRecord[]>('GET', '/v1/items?includeArchived=true'),
  updateItem: (id: string, input: Partial<ItemInput> & { active?: boolean }) =>
    send<ItemRecord>('PATCH', `/v1/items/${id}`, input),
  listSuppliers: () => send<SupplierRecord[]>('GET', '/v1/suppliers?includeArchived=true'),
  updateSupplier: (id: string, input: Partial<SupplierInput> & { active?: boolean }) =>
    send<SupplierRecord>('PATCH', `/v1/suppliers/${id}`, input),
  listLocations: () => send<LocationRecord[]>('GET', '/v1/locations?includeArchived=true'),
  updateLocation: (id: string, input: Partial<LocationInput> & { active?: boolean }) =>
    send<LocationRecord>('PATCH', `/v1/locations/${id}`, input),
};
