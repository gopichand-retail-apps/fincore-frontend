import { z } from 'zod'

declare const __FINCORE_CONTENT_MODEL__: typeof import('../public/fincore-model.json')

const placeholders = /\{\{([A-Za-z0-9_]+)\}\}/g
const requiredMessages = Object.entries(__FINCORE_CONTENT_MODEL__.messages)
const requiredData = Object.keys(__FINCORE_CONTENT_MODEL__.data)

function placeholderSignature(message: string): string {
  return (message.match(placeholders) ?? []).sort().join()
}

export const contentModelSchema = z
  .object({
    version: z.literal(1),
    appId: z.string().min(1),
    locale: z.string().min(2),
    messages: z.record(z.string(), z.string()).refine((messages) =>
      requiredMessages.every(([key, source]) => {
        const value = messages[key]
        return (
          typeof value === 'string' &&
          value.trim() !== '' &&
          placeholderSignature(value) === placeholderSignature(source)
        )
      }),
    ),
    data: z.record(z.string(), z.unknown()).refine((data) => requiredData.every((key) => Object.hasOwn(data, key))),
  })
  .strict()

export type ContentModel = z.infer<typeof contentModelSchema>
export type MessageValues = Record<string, string | number>
export type Translate = (key: string, values?: MessageValues) => string

export const bundledContentModel = contentModelSchema.parse(__FINCORE_CONTENT_MODEL__)

export function translateMessage(model: ContentModel, key: string, values: MessageValues): string {
  const template = model.messages[key]
  if (template === undefined) throw new Error(`CONTENT_KEY_MISSING:${key}`)
  return template.replace(placeholders, (_match, name: string) => {
    const replacement = values[name]
    if (replacement === undefined) throw new Error(`CONTENT_VALUE_MISSING:${name}`)
    return String(replacement)
  })
}

export function dataString(model: ContentModel, key: string): string {
  const value = model.data[key]
  if (typeof value !== 'string') throw new Error(`CONTENT_DATA_INVALID:${key}`)
  return value
}

export function dataStringRecord(model: ContentModel, key: string): Record<string, string> {
  const parsed = z.record(z.string(), z.string()).safeParse(model.data[key])
  if (!parsed.success) throw new Error(`CONTENT_DATA_INVALID:${key}`)
  return parsed.data
}

export function dataStringFrom(model: ContentModel, key: string, itemKey: string): string {
  const record = z.record(z.string(), z.string()).safeParse(model.data[key])
  const value = record.success ? record.data[itemKey] : undefined
  if (typeof value !== 'string') throw new Error(`CONTENT_DATA_INVALID:${key}.${itemKey}`)
  return value
}

export function ledgerEntryDescription(
  model: ContentModel,
  t: Translate,
  entry: { description: string; transferId?: string; amountMinor: number },
): string {
  if (entry.transferId) {
    return t(entry.amountMinor < 0 ? 'ledger.transferSent' : 'ledger.transferReceived')
  }
  return dataStringFrom(model, 'ledgerDescriptions', entry.description)
}

export function dataKeys(model: ContentModel, key: string): string[] {
  const parsed = z.record(z.string(), z.unknown()).safeParse(model.data[key])
  if (!parsed.success) throw new Error(`CONTENT_DATA_INVALID:${key}`)
  return Object.keys(parsed.data)
}

export function dataStringAt(model: ContentModel, key: string, itemKey: string, field: string): string {
  const record = z.record(z.string(), z.unknown()).safeParse(model.data[key])
  const item = record.success ? z.record(z.string(), z.unknown()).safeParse(record.data[itemKey]) : null
  const value = item?.success ? item.data[field] : undefined
  if (typeof value !== 'string') {
    throw new Error(`CONTENT_DATA_INVALID:${key}.${itemKey}.${field}`)
  }
  return value
}

export function errorMessage(model: ContentModel, translate: Translate, error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : ''
  const key = code ? `errors.${code}` : 'errors.requestFailed'
  return Object.hasOwn(model.messages, key) ? translate(key) : translate('errors.requestFailed')
}
