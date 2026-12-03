/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { conformityCounts } from '../src/inspection/answers';
import type { Conformity, ItemSnapshot } from '../src/api/types';

const item = (
  id: string,
  responseType: ItemSnapshot['responseType'],
  conformity: Conformity | null = null,
): ItemSnapshot => ({
  id,
  sectionTitle: 'Segurança',
  sectionDescription: null,
  sectionOrder: 1,
  itemCode: id,
  itemTitle: id,
  itemDescription: null,
  responseType,
  required: true,
  rulesJson: null,
  optionsJson: null,
  itemOrder: 1,
  answer: conformity ? {
    id: `answer-${id}`,
    inspectionItemId: id,
    valueText: null,
    valueNumber: null,
    valueBoolean: null,
    valueDate: null,
    valueJson: null,
    observation: null,
    conformity,
    answeredBy: null,
    serverReceivedAt: null,
    version: 1,
  } : null,
});

test('conta apenas respostas dos itens CONFORMITY', () => {
  const items = [
    item('ok', 'CONFORMITY', 'CONFORMING'),
    item('nc', 'CONFORMITY', 'NON_CONFORMING'),
    item('na', 'CONFORMITY', 'NOT_APPLICABLE'),
    item('number', 'NUMBER'),
    item('text', 'TEXT_LONG'),
  ];

  assert.deepEqual(conformityCounts(items, {}), {
    conforming: 1,
    nonConforming: 1,
    notApplicable: 1,
  });
});

test('resposta local pendente substitui o valor do servidor na contagem', () => {
  const items = [item('item-1', 'CONFORMITY', 'CONFORMING')];

  assert.deepEqual(
    conformityCounts(items, {
      'item-1': { inspectionItemId: 'item-1', conformity: 'NON_CONFORMING' },
    }),
    { conforming: 0, nonConforming: 1, notApplicable: 0 },
  );
});
