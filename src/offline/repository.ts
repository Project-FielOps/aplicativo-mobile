import {
  equipment as equipmentApi,
  evidence as evidenceApi,
  inspections as inspectionsApi,
  nonConformities as ncApi,
} from '../api/endpoints';
import type { Equipment, EvidenceResponse, InspectionDetail, InspectionSummary, NonConformityResponse } from '../api/types';
import { cache, withCache } from './cache';

/** Carteira do técnico: rede quando há, cache local quando não há. */
export async function listMine(userId: string | undefined): Promise<{ content: InspectionSummary[]; fromCache: boolean }> {
  const { value, fromCache } = await withCache(
    async () => (await inspectionsApi.list({ technicianId: userId, size: 100, sort: 'scheduledFor,asc' })).content,
    () => cache.getList(),
    (items) => cache.putList(items),
  );
  return { content: value, fromCache };
}

export function getInspection(id: string): Promise<{ value: InspectionDetail; fromCache: boolean }> {
  return withCache(() => inspectionsApi.get(id), () => cache.getInspection(id), (d) => cache.putInspection(d));
}

/**
 * Fotos já recebidas pelo servidor. Ficam em cache para que, ao reabrir o app offline, a
 * foto já sincronizada continue contando para o item — senão ela "some" da tela e o envio
 * fica bloqueado por falta de evidência que o servidor já tem.
 */
export async function listEvidence(inspectionId: string): Promise<EvidenceResponse[]> {
  try {
    const { value } = await withCache(
      () => evidenceApi.list(inspectionId),
      () => cache.getEvidence(inspectionId),
      (items) => cache.putEvidence(inspectionId, items),
    );
    return value;
  } catch {
    return [];
  }
}

/** NCs já registradas no servidor, com cache para o resumo continuar correto offline. */
export async function listNonConformities(inspectionId: string): Promise<NonConformityResponse[]> {
  try {
    const { value } = await withCache(
      () => ncApi.list(inspectionId),
      () => cache.getNonConformities(inspectionId),
      (items) => cache.putNonConformities(inspectionId, items),
    );
    return value;
  } catch {
    return [];
  }
}

export async function getEquipment(id: string): Promise<Equipment | null> {
  try {
    const { value } = await withCache(() => equipmentApi.get(id), () => cache.getEquipment(id), (e) => cache.putEquipment(e));
    return value;
  } catch {
    return null;
  }
}
