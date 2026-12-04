import { evidence as evidenceApi, mobileSync } from '../api/endpoints';
import type { PushResult, SyncTransport } from './engine';
import { cache } from './cache';

/** Transporte real do app: push idempotente e upload idempotente da FieldOps API. */
export const apiTransport: SyncTransport = {
  async push(deviceId, operations) {
    const response = await mobileSync.push(deviceId, operations);
    return response.results as PushResult[];
  },
  async uploadEvidence(entry) {
    const op = entry.operation;
    if (op.kind !== 'evidence') throw new Error('Operação não é evidência.');
    const saved = await evidenceApi.upload(op.inspectionId, op.photo, {
      operationId: entry.id,
      inspectionItemId: op.itemId ?? null,
      nonConformityOperationId: op.nonConformityOperationId ?? null,
      description: op.description,
      latitude: op.latitude,
      longitude: op.longitude,
    });
    // Guarda a foto recebida no cache local da inspeção: se o app for reaberto offline, ela
    // continua contando como evidência do item (o servidor já a tem).
    if (saved?.id) {
      const cached = (await cache.getEvidence(op.inspectionId)) ?? [];
      if (!cached.some((p) => p.id === saved.id)) {
        await cache.putEvidence(op.inspectionId, [...cached, saved]);
      }
    }
  },
};
