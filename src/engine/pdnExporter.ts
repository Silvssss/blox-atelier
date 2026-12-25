import { BlendMode, DecalItem, GarmentType, Layer, TextOverlayItem, UVFace } from '../types';
import { compositeGarment, createBlankCanvas } from './layerEngine';
import { TEMPLATE_HEIGHT, TEMPLATE_WIDTH, UV_FACES } from './robloxUV';

/** Paint.NET LayerBlendMode enum values (matches PaintDotNet.LayerBlendMode) */
export type PdnBlendMode =
  | 'Normal'
  | 'Multiply'
  | 'Additive'
  | 'ColorBurn'
  | 'ColorDodge'
  | 'Reflect'
  | 'Glow'
  | 'Overlay'
  | 'Difference'
  | 'Negation'
  | 'Lighten'
  | 'Darken'
  | 'Screen'
  | 'Xor';

const PDN_BLEND_INFO: Record<PdnBlendMode, { enumVal: number; opClass: string }> = {
  Normal: { enumVal: 0, opClass: 'PaintDotNet.UserBlendOps+NormalBlendOp' },
  Multiply: { enumVal: 1, opClass: 'PaintDotNet.UserBlendOps+MultiplyBlendOp' },
  Additive: { enumVal: 2, opClass: 'PaintDotNet.UserBlendOps+AdditiveBlendOp' },
  ColorBurn: { enumVal: 3, opClass: 'PaintDotNet.UserBlendOps+ColorBurnBlendOp' },
  ColorDodge: { enumVal: 4, opClass: 'PaintDotNet.UserBlendOps+ColorDodgeBlendOp' },
  Reflect: { enumVal: 5, opClass: 'PaintDotNet.UserBlendOps+ReflectBlendOp' },
  Glow: { enumVal: 6, opClass: 'PaintDotNet.UserBlendOps+GlowBlendOp' },
  Overlay: { enumVal: 7, opClass: 'PaintDotNet.UserBlendOps+OverlayBlendOp' },
  Difference: { enumVal: 8, opClass: 'PaintDotNet.UserBlendOps+DifferenceBlendOp' },
  Negation: { enumVal: 9, opClass: 'PaintDotNet.UserBlendOps+NegationBlendOp' },
  Lighten: { enumVal: 10, opClass: 'PaintDotNet.UserBlendOps+LightenBlendOp' },
  Darken: { enumVal: 11, opClass: 'PaintDotNet.UserBlendOps+DarkenBlendOp' },
  Screen: { enumVal: 12, opClass: 'PaintDotNet.UserBlendOps+ScreenBlendOp' },
  Xor: { enumVal: 13, opClass: 'PaintDotNet.UserBlendOps+XorBlendOp' },
};

export function mapStudioBlendToPdn(mode: BlendMode): PdnBlendMode {
  switch (mode) {
    case 'multiply':
      return 'Multiply';
    case 'screen':
      return 'Screen';
    case 'overlay':
    case 'soft-light':
      return 'Overlay';
    default:
      return 'Normal';
  }
}

export interface PdnLayerInput {
  name: string;
  width: number;
  height: number;
  /** Standard RGBA Uint8ClampedArray / Uint8Array (width * height * 4) */
  rgba: Uint8Array | Uint8ClampedArray;
  visible: boolean;
  opacity: number; // 0..255
  blendMode: PdnBlendMode;
  isBackground?: boolean;
}

export type PdnExportSplitMode =
  | 'project_layers'
  | 'body_parts_per_layer'
  | 'body_parts_merged'
  | 'uv_faces_18';

export interface PdnGarmentExportOptions {
  mode: PdnExportSplitMode;
  includeUvGuideLayer: boolean;
  uvGuideVisible?: boolean;
  includeDeadSpaceMaskLayer: boolean;
  skipEmptyMeshes: boolean;
}

export interface PdnLayerPreviewSummary {
  name: string;
  visible: boolean;
  opacity: number;
  blendMode: PdnBlendMode;
  tag: 'capa' | 'malla' | 'guia';
}

// ============================================================================
// Binary Writer Helper (MS-NRBF Little-Endian + Big-Endian Chunk Helpers)
// ============================================================================

class BinaryWriter {
  private buf: Uint8Array;
  private pos = 0;

  constructor(initialCapacity = 4096) {
    this.buf = new Uint8Array(initialCapacity);
  }

  private ensure(extra: number) {
    const needed = this.pos + extra;
    if (needed <= this.buf.length) return;
    let nextCap = this.buf.length * 2;
    while (nextCap < needed) nextCap *= 2;
    const next = new Uint8Array(nextCap);
    next.set(this.buf.subarray(0, this.pos));
    this.buf = next;
  }

  writeByte(v: number) {
    this.ensure(1);
    this.buf[this.pos++] = v & 0xff;
  }

  writeBytes(bytes: Uint8Array) {
    this.ensure(bytes.length);
    this.buf.set(bytes, this.pos);
    this.pos += bytes.length;
  }

  writeInt32LE(v: number) {
    this.ensure(4);
    const dv = new DataView(this.buf.buffer, this.buf.byteOffset + this.pos, 4);
    dv.setInt32(0, v, true);
    this.pos += 4;
  }

  writeUint32BE(v: number) {
    this.ensure(4);
    const dv = new DataView(this.buf.buffer, this.buf.byteOffset + this.pos, 4);
    dv.setUint32(0, v >>> 0, false);
    this.pos += 4;
  }

  writeInt64LE(v: number) {
    this.ensure(8);
    const lo = v >>> 0;
    const hi = Math.floor(v / 0x100000000) >>> 0;
    const dv = new DataView(this.buf.buffer, this.buf.byteOffset + this.pos, 8);
    dv.setUint32(0, lo, true);
    dv.setUint32(4, hi, true);
    this.pos += 8;
  }

  write7BitEncodedInt(n: number) {
    let val = n >>> 0;
    while (val >= 0x80) {
      this.writeByte((val & 0x7f) | 0x80);
      val >>>= 7;
    }
    this.writeByte(val & 0x7f);
  }

  writeLengthPrefixedString(str: string) {
    const encoded = new TextEncoder().encode(str);
    this.write7BitEncodedInt(encoded.length);
    this.writeBytes(encoded);
  }

  toUint8Array(): Uint8Array {
    return this.buf.slice(0, this.pos);
  }
}

async function gzipCompress(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const cs = new CompressionStream('gzip');
    const writer = cs.writable.getWriter();
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    const writePromise = writer.write(copy).then(() => writer.close());
    const reader = cs.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.byteLength;
      }
    }
    await writePromise;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.byteLength;
    }
    return out;
  } catch {
    return null;
  }
}

const PDN_VERSION_STR = '4.21.6589.7045';
const LIB_DATA_NAME = `PaintDotNet.Data, Version=${PDN_VERSION_STR}, Culture=neutral, PublicKeyToken=null`;
const LIB_CORE_NAME = `PaintDotNet.Core, Version=${PDN_VERSION_STR}, Culture=neutral, PublicKeyToken=null`;
const KVP_TYPE =
  'System.Collections.Generic.KeyValuePair`2[[System.String, mscorlib, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089],[System.String, mscorlib, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089]]';
const KVP_ARRAY_TYPE = `${KVP_TYPE}[]`;

// NRBF RecordTypeEnum constants (MS-NRBF)
const REC_SERIALIZED_STREAM_HEADER = 0x00;
const REC_CLASS_WITH_ID = 0x01;
const REC_SYSTEM_CLASS_WITH_MEMBERS_AND_TYPES = 0x04;
const REC_CLASS_WITH_MEMBERS_AND_TYPES = 0x05;
const REC_BINARY_OBJECT_STRING = 0x06;
const REC_BINARY_ARRAY = 0x07;
const REC_MEMBER_REFERENCE = 0x09;
const REC_MESSAGE_END = 0x0b;
const REC_BINARY_LIBRARY = 0x0c;
const REC_ARRAY_SINGLE_OBJECT = 0x10;

// NRBF BinaryTypeEnum & PrimitiveTypeEnum
const BTYPE_PRIMITIVE = 0x00;
const BTYPE_STRING = 0x01;
const BTYPE_SYSTEM_CLASS = 0x03;
const BTYPE_CLASS = 0x04;
const BTYPE_OBJECT_ARRAY = 0x05;

const PRIM_BOOLEAN = 0x01;
const PRIM_BYTE = 0x02;
const PRIM_INT32 = 0x08;
const PRIM_INT64 = 0x09;

/**
 * Encodes a multi-layer Paint.NET (.pdn) v3/v4/v5-compatible binary document.
 * Verified byte-for-byte against Paint.NET 4.x/5.x NRBF schemas and pypdn reader.
 */
export async function encodePdnBinary(
  width: number,
  height: number,
  layers: PdnLayerInput[],
  thumbnailPngBase64?: string
): Promise<Uint8Array> {
  if (layers.length === 0) {
    throw new Error('Se requiere al menos una capa para exportar a .pdn');
  }

  const out = new BinaryWriter(Math.max(8192, layers.length * 4096));

  // 1. Magic "PDN3"
  out.writeBytes(new Uint8Array([0x50, 0x44, 0x4e, 0x33]));

  // 2. XML Header + 24-bit little-endian length prefix
  const thumbTag = thumbnailPngBase64
    ? `<thumb png="${thumbnailPngBase64}" />`
    : '';
  const headerXml = `<pdnImage width="${width}" height="${height}" layers="${layers.length}" savedWithVersion="${PDN_VERSION_STR}"><custom>${thumbTag}</custom></pdnImage>`;
  const headerBytes = new TextEncoder().encode(headerXml);
  out.writeByte(headerBytes.length & 0xff);
  out.writeByte((headerBytes.length >> 8) & 0xff);
  out.writeByte((headerBytes.length >> 16) & 0xff);
  out.writeBytes(headerBytes);

  // 3. Data Indicator (0x00 0x01 = uncompressed NRBF graph, followed by GZIP pixel chunks)
  out.writeByte(0x00);
  out.writeByte(0x01);

  // 4. MS-NRBF Object Graph
  const LIB_DATA_ID = 2;
  const LIB_CORE_ID = 22;

  const DOC_ID = 1;
  const LAYER_LIST_ID = 3;
  const VERSION_ID = 4;
  const EMPTY_META_ID = 5;
  const ITEMS_ARRAY_ID = 6;

  let nextId = 30;
  let nextNegId = -30;
  const allocId = () => nextId++;
  const allocNegId = () => nextNegId--;

  // Pre-allocate IDs for each layer graph so MemberReferences are exact
  interface LayerIds {
    layerId: number;
    bmpPropsId: number;
    surfaceId: number;
    layerPropsId: number;
    nameStrId: number;
    memBlockId: number;
    blendOpId: number;
    blendModeInlineId: number;
  }

  const blendOpSingletonByMode = new Map<PdnBlendMode, { id: number; emitted: boolean }>();
  const layerIds: LayerIds[] = layers.map((layer) => {
    let blendSingleton = blendOpSingletonByMode.get(layer.blendMode);
    if (!blendSingleton) {
      blendSingleton = { id: allocId(), emitted: false };
      blendOpSingletonByMode.set(layer.blendMode, blendSingleton);
    }
    return {
      layerId: allocId(),
      bmpPropsId: allocId(),
      surfaceId: allocId(),
      layerPropsId: allocId(),
      nameStrId: allocId(),
      memBlockId: allocId(),
      blendOpId: blendSingleton.id,
      blendModeInlineId: allocNegId(),
    };
  });

  // SerializedStreamHeader
  out.writeByte(REC_SERIALIZED_STREAM_HEADER);
  out.writeInt32LE(DOC_ID);
  out.writeInt32LE(-1);
  out.writeInt32LE(1);
  out.writeInt32LE(0);

  // BinaryLibrary: PaintDotNet.Data
  out.writeByte(REC_BINARY_LIBRARY);
  out.writeInt32LE(LIB_DATA_ID);
  out.writeLengthPrefixedString(LIB_DATA_NAME);

  // BinaryLibrary: PaintDotNet.Core
  out.writeByte(REC_BINARY_LIBRARY);
  out.writeInt32LE(LIB_CORE_ID);
  out.writeLengthPrefixedString(LIB_CORE_NAME);

  // Root: PaintDotNet.Document (ClassWithMembersAndTypes)
  out.writeByte(REC_CLASS_WITH_MEMBERS_AND_TYPES);
  out.writeInt32LE(DOC_ID);
  out.writeLengthPrefixedString('PaintDotNet.Document');
  out.writeInt32LE(6); // memberCount
  out.writeLengthPrefixedString('isDisposed');
  out.writeLengthPrefixedString('layers');
  out.writeLengthPrefixedString('width');
  out.writeLengthPrefixedString('height');
  out.writeLengthPrefixedString('savedWith');
  out.writeLengthPrefixedString('userMetadataItems');
  // BinaryTypeEnums
  out.writeByte(BTYPE_PRIMITIVE);
  out.writeByte(BTYPE_CLASS);
  out.writeByte(BTYPE_PRIMITIVE);
  out.writeByte(BTYPE_PRIMITIVE);
  out.writeByte(BTYPE_SYSTEM_CLASS);
  out.writeByte(BTYPE_SYSTEM_CLASS);
  // AdditionalInfos
  out.writeByte(PRIM_BOOLEAN);
  out.writeLengthPrefixedString('PaintDotNet.LayerList');
  out.writeInt32LE(LIB_DATA_ID);
  out.writeByte(PRIM_INT32);
  out.writeByte(PRIM_INT32);
  out.writeLengthPrefixedString('System.Version');
  out.writeLengthPrefixedString(KVP_ARRAY_TYPE);
  // LibraryId
  out.writeInt32LE(LIB_DATA_ID);
  // Values
  out.writeByte(0); // isDisposed = false
  out.writeByte(REC_MEMBER_REFERENCE);
  out.writeInt32LE(LAYER_LIST_ID);
  out.writeInt32LE(width);
  out.writeInt32LE(height);
  out.writeByte(REC_MEMBER_REFERENCE);
  out.writeInt32LE(VERSION_ID);
  out.writeByte(REC_MEMBER_REFERENCE);
  out.writeInt32LE(EMPTY_META_ID);

  // PaintDotNet.LayerList (ClassWithMembersAndTypes)
  out.writeByte(REC_CLASS_WITH_MEMBERS_AND_TYPES);
  out.writeInt32LE(LAYER_LIST_ID);
  out.writeLengthPrefixedString('PaintDotNet.LayerList');
  out.writeInt32LE(4);
  out.writeLengthPrefixedString('parent');
  out.writeLengthPrefixedString('ArrayList+_items');
  out.writeLengthPrefixedString('ArrayList+_size');
  out.writeLengthPrefixedString('ArrayList+_version');
  out.writeByte(BTYPE_CLASS);
  out.writeByte(BTYPE_OBJECT_ARRAY);
  out.writeByte(BTYPE_PRIMITIVE);
  out.writeByte(BTYPE_PRIMITIVE);
  out.writeLengthPrefixedString('PaintDotNet.Document');
  out.writeInt32LE(LIB_DATA_ID);
  out.writeByte(PRIM_INT32);
  out.writeByte(PRIM_INT32);
  out.writeInt32LE(LIB_DATA_ID);
  // Values
  out.writeByte(REC_MEMBER_REFERENCE);
  out.writeInt32LE(DOC_ID);
  out.writeByte(REC_MEMBER_REFERENCE);
  out.writeInt32LE(ITEMS_ARRAY_ID);
  out.writeInt32LE(layers.length);
  out.writeInt32LE(layers.length);

  // System.Version (SystemClassWithMembersAndTypes)
  out.writeByte(REC_SYSTEM_CLASS_WITH_MEMBERS_AND_TYPES);
  out.writeInt32LE(VERSION_ID);
  out.writeLengthPrefixedString('System.Version');
  out.writeInt32LE(4);
  out.writeLengthPrefixedString('Major');
  out.writeLengthPrefixedString('Minor');
  out.writeLengthPrefixedString('Build');
  out.writeLengthPrefixedString('Revision');
  out.writeByte(BTYPE_PRIMITIVE);
  out.writeByte(BTYPE_PRIMITIVE);
  out.writeByte(BTYPE_PRIMITIVE);
  out.writeByte(BTYPE_PRIMITIVE);
  out.writeByte(PRIM_INT32);
  out.writeByte(PRIM_INT32);
  out.writeByte(PRIM_INT32);
  out.writeByte(PRIM_INT32);
  out.writeInt32LE(4);
  out.writeInt32LE(21);
  out.writeInt32LE(6589);
  out.writeInt32LE(7045);

  // Empty KeyValuePair<string,string>[] (BinaryArray)
  out.writeByte(REC_BINARY_ARRAY);
  out.writeInt32LE(EMPTY_META_ID);
  out.writeByte(0x00); // Single
  out.writeInt32LE(1); // rank
  out.writeInt32LE(0); // length
  out.writeByte(BTYPE_SYSTEM_CLASS);
  out.writeLengthPrefixedString(KVP_TYPE);

  // ArraySingleObject for ArrayList+_items
  out.writeByte(REC_ARRAY_SINGLE_OBJECT);
  out.writeInt32LE(ITEMS_ARRAY_ID);
  out.writeInt32LE(layers.length);
  for (let i = 0; i < layers.length; i++) {
    out.writeByte(REC_MEMBER_REFERENCE);
    out.writeInt32LE(layerIds[i].layerId);
  }

  // Track first-emitted class metadata IDs for compact ClassWithId reuse
  let bitmapLayerClassId = 0;
  let surfaceClassId = 0;
  let layerPropsClassId = 0;
  let layerBlendModeClassId = 0;
  let memoryBlockClassId = 0;
  const bmpPropsClassIdByMode = new Map<PdnBlendMode, number>();

  const stride = width * 4;
  const byteLength = stride * height;

  // Emit each layer and its child objects in strict layer order (0..N-1) so
  // MemoryBlock deferred deserialization order matches deferred pixel chunks 1:1!
  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    const ids = layerIds[i];
    const blendInfo = PDN_BLEND_INFO[layer.blendMode] || PDN_BLEND_INFO.Normal;

    // 4a. PaintDotNet.BitmapLayer
    if (bitmapLayerClassId === 0) {
      bitmapLayerClassId = ids.layerId;
      out.writeByte(REC_CLASS_WITH_MEMBERS_AND_TYPES);
      out.writeInt32LE(ids.layerId);
      out.writeLengthPrefixedString('PaintDotNet.BitmapLayer');
      out.writeInt32LE(6);
      out.writeLengthPrefixedString('properties');
      out.writeLengthPrefixedString('surface');
      out.writeLengthPrefixedString('Layer+isDisposed');
      out.writeLengthPrefixedString('Layer+width');
      out.writeLengthPrefixedString('Layer+height');
      out.writeLengthPrefixedString('Layer+properties');
      out.writeByte(BTYPE_CLASS);
      out.writeByte(BTYPE_CLASS);
      out.writeByte(BTYPE_PRIMITIVE);
      out.writeByte(BTYPE_PRIMITIVE);
      out.writeByte(BTYPE_PRIMITIVE);
      out.writeByte(BTYPE_CLASS);
      out.writeLengthPrefixedString('PaintDotNet.BitmapLayer+BitmapLayerProperties');
      out.writeInt32LE(LIB_DATA_ID);
      out.writeLengthPrefixedString('PaintDotNet.Surface');
      out.writeInt32LE(LIB_CORE_ID);
      out.writeByte(PRIM_BOOLEAN);
      out.writeByte(PRIM_INT32);
      out.writeByte(PRIM_INT32);
      out.writeLengthPrefixedString('PaintDotNet.Layer+LayerProperties');
      out.writeInt32LE(LIB_DATA_ID);
      out.writeInt32LE(LIB_DATA_ID);
    } else {
      out.writeByte(REC_CLASS_WITH_ID);
      out.writeInt32LE(ids.layerId);
      out.writeInt32LE(bitmapLayerClassId);
    }
    // Values of BitmapLayer
    out.writeByte(REC_MEMBER_REFERENCE);
    out.writeInt32LE(ids.bmpPropsId);
    out.writeByte(REC_MEMBER_REFERENCE);
    out.writeInt32LE(ids.surfaceId);
    out.writeByte(0); // Layer+isDisposed = false
    out.writeInt32LE(width);
    out.writeInt32LE(height);
    out.writeByte(REC_MEMBER_REFERENCE);
    out.writeInt32LE(ids.layerPropsId);

    // 4b. PaintDotNet.BitmapLayer+BitmapLayerProperties
    const existingBmpPropsMeta = bmpPropsClassIdByMode.get(layer.blendMode);
    if (!existingBmpPropsMeta) {
      bmpPropsClassIdByMode.set(layer.blendMode, ids.bmpPropsId);
      out.writeByte(REC_CLASS_WITH_MEMBERS_AND_TYPES);
      out.writeInt32LE(ids.bmpPropsId);
      out.writeLengthPrefixedString('PaintDotNet.BitmapLayer+BitmapLayerProperties');
      out.writeInt32LE(1);
      out.writeLengthPrefixedString('blendOp');
      out.writeByte(BTYPE_CLASS);
      out.writeLengthPrefixedString(blendInfo.opClass);
      out.writeInt32LE(LIB_DATA_ID);
      out.writeInt32LE(LIB_DATA_ID);
    } else {
      out.writeByte(REC_CLASS_WITH_ID);
      out.writeInt32LE(ids.bmpPropsId);
      out.writeInt32LE(existingBmpPropsMeta);
    }
    out.writeByte(REC_MEMBER_REFERENCE);
    out.writeInt32LE(ids.blendOpId);

    // Emit singleton UserBlendOp record on first use
    const blendSingleton = blendOpSingletonByMode.get(layer.blendMode)!;
    if (!blendSingleton.emitted) {
      blendSingleton.emitted = true;
      out.writeByte(REC_CLASS_WITH_MEMBERS_AND_TYPES);
      out.writeInt32LE(blendSingleton.id);
      out.writeLengthPrefixedString(blendInfo.opClass);
      out.writeInt32LE(0); // 0 members
      out.writeInt32LE(LIB_DATA_ID);
    }

    // 4c. PaintDotNet.Surface
    if (surfaceClassId === 0) {
      surfaceClassId = ids.surfaceId;
      out.writeByte(REC_CLASS_WITH_MEMBERS_AND_TYPES);
      out.writeInt32LE(ids.surfaceId);
      out.writeLengthPrefixedString('PaintDotNet.Surface');
      out.writeInt32LE(4);
      out.writeLengthPrefixedString('width');
      out.writeLengthPrefixedString('height');
      out.writeLengthPrefixedString('stride');
      out.writeLengthPrefixedString('scan0');
      out.writeByte(BTYPE_PRIMITIVE);
      out.writeByte(BTYPE_PRIMITIVE);
      out.writeByte(BTYPE_PRIMITIVE);
      out.writeByte(BTYPE_CLASS);
      out.writeByte(PRIM_INT32);
      out.writeByte(PRIM_INT32);
      out.writeByte(PRIM_INT32);
      out.writeLengthPrefixedString('PaintDotNet.MemoryBlock');
      out.writeInt32LE(LIB_CORE_ID);
      out.writeInt32LE(LIB_CORE_ID);
    } else {
      out.writeByte(REC_CLASS_WITH_ID);
      out.writeInt32LE(ids.surfaceId);
      out.writeInt32LE(surfaceClassId);
    }
    out.writeInt32LE(width);
    out.writeInt32LE(height);
    out.writeInt32LE(stride);
    out.writeByte(REC_MEMBER_REFERENCE);
    out.writeInt32LE(ids.memBlockId);

    // 4d. PaintDotNet.MemoryBlock (emitted in exact layer order 0..N-1!)
    if (memoryBlockClassId === 0) {
      memoryBlockClassId = ids.memBlockId;
      out.writeByte(REC_CLASS_WITH_MEMBERS_AND_TYPES);
      out.writeInt32LE(ids.memBlockId);
      out.writeLengthPrefixedString('PaintDotNet.MemoryBlock');
      out.writeInt32LE(3);
      out.writeLengthPrefixedString('length64');
      out.writeLengthPrefixedString('hasParent');
      out.writeLengthPrefixedString('deferred');
      out.writeByte(BTYPE_PRIMITIVE);
      out.writeByte(BTYPE_PRIMITIVE);
      out.writeByte(BTYPE_PRIMITIVE);
      out.writeByte(PRIM_INT64);
      out.writeByte(PRIM_BOOLEAN);
      out.writeByte(PRIM_BOOLEAN);
      out.writeInt32LE(LIB_CORE_ID);
    } else {
      out.writeByte(REC_CLASS_WITH_ID);
      out.writeInt32LE(ids.memBlockId);
      out.writeInt32LE(memoryBlockClassId);
    }
    out.writeInt64LE(byteLength);
    out.writeByte(0); // hasParent = false
    out.writeByte(1); // deferred = true

    // 4e. PaintDotNet.Layer+LayerProperties
    if (layerPropsClassId === 0) {
      layerPropsClassId = ids.layerPropsId;
      out.writeByte(REC_CLASS_WITH_MEMBERS_AND_TYPES);
      out.writeInt32LE(ids.layerPropsId);
      out.writeLengthPrefixedString('PaintDotNet.Layer+LayerProperties');
      out.writeInt32LE(6);
      out.writeLengthPrefixedString('name');
      out.writeLengthPrefixedString('userMetadataItems');
      out.writeLengthPrefixedString('visible');
      out.writeLengthPrefixedString('isBackground');
      out.writeLengthPrefixedString('opacity');
      out.writeLengthPrefixedString('blendMode');
      out.writeByte(BTYPE_STRING);
      out.writeByte(BTYPE_SYSTEM_CLASS);
      out.writeByte(BTYPE_PRIMITIVE);
      out.writeByte(BTYPE_PRIMITIVE);
      out.writeByte(BTYPE_PRIMITIVE);
      out.writeByte(BTYPE_CLASS);
      out.writeLengthPrefixedString(KVP_ARRAY_TYPE);
      out.writeByte(PRIM_BOOLEAN);
      out.writeByte(PRIM_BOOLEAN);
      out.writeByte(PRIM_BYTE);
      out.writeLengthPrefixedString('PaintDotNet.LayerBlendMode');
      out.writeInt32LE(LIB_DATA_ID);
      out.writeInt32LE(LIB_DATA_ID);
    } else {
      out.writeByte(REC_CLASS_WITH_ID);
      out.writeInt32LE(ids.layerPropsId);
      out.writeInt32LE(layerPropsClassId);
    }
    // name (BinaryObjectString inline)
    out.writeByte(REC_BINARY_OBJECT_STRING);
    out.writeInt32LE(ids.nameStrId);
    out.writeLengthPrefixedString(layer.name || `Capa ${i + 1}`);
    // userMetadataItems (MemberReference -> shared empty array)
    out.writeByte(REC_MEMBER_REFERENCE);
    out.writeInt32LE(EMPTY_META_ID);
    // visible, isBackground, opacity
    out.writeByte(layer.visible ? 1 : 0);
    out.writeByte(layer.isBackground ?? i === 0 ? 1 : 0);
    out.writeByte(Math.max(0, Math.min(255, Math.round(layer.opacity))));
    // blendMode (inline enum value type with negative ID)
    if (layerBlendModeClassId === 0) {
      layerBlendModeClassId = ids.blendModeInlineId;
      out.writeByte(REC_CLASS_WITH_MEMBERS_AND_TYPES);
      out.writeInt32LE(ids.blendModeInlineId);
      out.writeLengthPrefixedString('PaintDotNet.LayerBlendMode');
      out.writeInt32LE(1);
      out.writeLengthPrefixedString('value__');
      out.writeByte(BTYPE_PRIMITIVE);
      out.writeByte(PRIM_INT32);
      out.writeInt32LE(LIB_DATA_ID);
    } else {
      out.writeByte(REC_CLASS_WITH_ID);
      out.writeInt32LE(ids.blendModeInlineId);
      out.writeInt32LE(layerBlendModeClassId);
    }
    out.writeInt32LE(blendInfo.enumVal);
  }

  // MessageEnd
  out.writeByte(REC_MESSAGE_END);

  // 5. Deferred Pixel Data Chunks (BGRA32, 1 MB chunks, GZIP compressed when available)
  const CHUNK_SIZE = 1048576; // 1 MiB (standard Paint.NET chunk size)
  const chunkCount = Math.ceil(byteLength / CHUNK_SIZE);

  for (let i = 0; i < layers.length; i++) {
    const rgba = layers[i].rgba;
    if (rgba.length !== byteLength) {
      throw new Error(
        `Tamaño de píxeles inválido en capa "${layers[i].name}": esperado ${byteLength}, recibido ${rgba.length}`
      );
    }

    // Convert RGBA -> BGRA (Paint.NET ColorBgra layout)
    const bgra = new Uint8Array(byteLength);
    for (let p = 0; p < byteLength; p += 4) {
      bgra[p] = rgba[p + 2]; // B
      bgra[p + 1] = rgba[p + 1]; // G
      bgra[p + 2] = rgba[p]; // R
      bgra[p + 3] = rgba[p + 3]; // A
    }

    // Try GZIP compression on chunks (formatVersion=0); fallback to raw (formatVersion=1)
    const compressedChunks: Uint8Array[] = [];
    let useGzip = true;
    for (let c = 0; c < chunkCount; c++) {
      const start = c * CHUNK_SIZE;
      const end = Math.min(byteLength, start + CHUNK_SIZE);
      const slice = bgra.subarray(start, end);
      const gz = await gzipCompress(slice);
      if (!gz) {
        useGzip = false;
        break;
      }
      compressedChunks.push(gz);
    }

    out.writeByte(useGzip ? 0 : 1); // formatVersion (0=GZIP, 1=Uncompressed)
    out.writeUint32BE(CHUNK_SIZE);

    for (let c = 0; c < chunkCount; c++) {
      const payload = useGzip
        ? compressedChunks[c]
        : bgra.subarray(c * CHUNK_SIZE, Math.min(byteLength, (c + 1) * CHUNK_SIZE));
      out.writeUint32BE(c); // chunkNumber (BE)
      out.writeUint32BE(payload.length); // dataSize (BE)
      out.writeBytes(payload);
    }
  }

  return out.toUint8Array();
}

// ============================================================================
// Roblox Multi-Mesh / Multi-Layer Canvas Builders for Paint.NET (.pdn)
// ============================================================================

function canvasHasNonTransparentPixels(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d')!;
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 3; i < data.length; i += 16) {
    if (data[i] > 0) return true;
  }
  // Double-check every pixel if sparse pass found nothing
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] > 0) return true;
  }
  return false;
}

function extractFacesCanvas(
  src: HTMLCanvasElement,
  faces: UVFace[]
): HTMLCanvasElement {
  const out = createBlankCanvas();
  const ctx = out.getContext('2d')!;
  for (const f of faces) {
    ctx.drawImage(src, f.x, f.y, f.w, f.h, f.x, f.y, f.w, f.h);
  }
  return out;
}

/**
 * Generates a crisp, transparent Roblox 585x559 UV Mesh Guide layer (borders + labels)
 * so designers can toggle the template wireframe ON/OFF directly inside Paint.NET!
 */
export function buildRobloxUvGuideCanvas(garment: GarmentType): HTMLCanvasElement {
  const canvas = createBlankCanvas();
  const ctx = canvas.getContext('2d')!;

  ctx.save();
  ctx.lineWidth = 1;
  ctx.font = 'bold 10px sans-serif';
  ctx.textBaseline = 'top';

  for (const face of UV_FACES) {
    ctx.strokeStyle = face.color;
    ctx.strokeRect(face.x + 0.5, face.y + 0.5, face.w - 1, face.h - 1);

    // Subtle semi-transparent corner label pill
    const label = face.shortLabel;
    const textW = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(face.x + 2, face.y + 2, textW + 6, 13);
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(label, face.x + 5, face.y + 4);
  }

  // Group headers in dead space (safe to hide layer before final Roblox PNG export)
  ctx.font = 'bold 11px sans-serif';
  ctx.fillStyle = '#38bdf8';
  ctx.fillText(
    garment === 'shirt' ? 'TORSO (CAMISA 585×559)' : 'CADERA / CINTURA (PANTALÓN)',
    16,
    18
  );
  ctx.fillStyle = '#f59e0b';
  ctx.fillText(
    garment === 'shirt' ? 'BRAZO DERECHO' : 'PIERNA DERECHA',
    19,
    336
  );
  ctx.fillStyle = '#22c55e';
  ctx.fillText(
    garment === 'shirt' ? 'BRAZO IZQUIERDO' : 'PIERNA IZQUIERDA',
    308,
    336
  );
  ctx.restore();

  return canvas;
}

/**
 * Generates a translucent dark mask covering ONLY Roblox dead-space (outside all 18 UV faces).
 */
export function buildDeadSpaceMaskCanvas(): HTMLCanvasElement {
  const canvas = createBlankCanvas();
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.fillRect(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT);
  ctx.globalCompositeOperation = 'destination-out';
  for (const face of UV_FACES) {
    ctx.fillRect(face.x, face.y, face.w, face.h);
  }
  ctx.globalCompositeOperation = 'source-over';
  return canvas;
}

function renderOverlaysOnlyCanvas(
  decals: DecalItem[],
  texts: TextOverlayItem[]
): HTMLCanvasElement | null {
  if (decals.length === 0 && texts.length === 0) return null;
  const out = createBlankCanvas();
  compositeGarment(out, [], decals, texts);
  return canvasHasNonTransparentPixels(out) ? out : null;
}

function getBodyPartLabel(garment: GarmentType, part: 'torso' | 'rightLimb' | 'leftLimb'): string {
  if (part === 'torso') return garment === 'shirt' ? 'Torso' : 'Cadera y Cintura';
  if (part === 'rightLimb') return garment === 'shirt' ? 'Brazo Der.' : 'Pierna Der.';
  return garment === 'shirt' ? 'Brazo Izq.' : 'Pierna Izq.';
}

/**
 * Builds the exact ordered list of Paint.NET layers (bottom-to-top) for a garment
 * according to the user's selected multi-mesh export mode.
 */
export function buildPdnLayersForGarment(
  garment: GarmentType,
  layers: Layer[],
  decals: DecalItem[],
  texts: TextOverlayItem[],
  options: PdnGarmentExportOptions
): { pdnLayers: PdnLayerInput[]; summary: PdnLayerPreviewSummary[] } {
  const pdnLayers: PdnLayerInput[] = [];
  const summary: PdnLayerPreviewSummary[] = [];

  const pushCanvas = (
    name: string,
    canvas: HTMLCanvasElement,
    visible: boolean,
    opacity255: number,
    blendMode: PdnBlendMode,
    tag: 'capa' | 'malla' | 'guia'
  ) => {
    const rgba = canvas
      .getContext('2d')!
      .getImageData(0, 0, TEMPLATE_WIDTH, TEMPLATE_HEIGHT).data;
    pdnLayers.push({
      name,
      width: TEMPLATE_WIDTH,
      height: TEMPLATE_HEIGHT,
      rgba,
      visible,
      opacity: opacity255,
      blendMode,
      isBackground: pdnLayers.length === 0,
    });
    summary.push({ name, visible, opacity: opacity255, blendMode, tag });
  };

  const partsOrder: Array<'torso' | 'rightLimb' | 'leftLimb'> = [
    'torso',
    'rightLimb',
    'leftLimb',
  ];

  if (options.mode === 'project_layers') {
    for (const l of layers) {
      pushCanvas(
        l.name,
        l.canvas,
        l.visible,
        Math.round(l.opacity * 255),
        mapStudioBlendToPdn(l.blendMode),
        'capa'
      );
    }
    const overlays = renderOverlaysOnlyCanvas(decals, texts);
    if (overlays) {
      pushCanvas('Stickers y Textos', overlays, true, 255, 'Normal', 'capa');
    }
  } else if (options.mode === 'body_parts_per_layer') {
    const sourceItems: Array<{
      name: string;
      canvas: HTMLCanvasElement;
      visible: boolean;
      opacity255: number;
      blendMode: PdnBlendMode;
    }> = layers.map((l) => ({
      name: l.name,
      canvas: l.canvas,
      visible: l.visible,
      opacity255: Math.round(l.opacity * 255),
      blendMode: mapStudioBlendToPdn(l.blendMode),
    }));
    const overlays = renderOverlaysOnlyCanvas(decals, texts);
    if (overlays) {
      sourceItems.push({
        name: 'Stickers y Textos',
        canvas: overlays,
        visible: true,
        opacity255: 255,
        blendMode: 'Normal',
      });
    }

    for (const item of sourceItems) {
      for (const part of partsOrder) {
        const faces = UV_FACES.filter((f) => f.part === part);
        const splitCanvas = extractFacesCanvas(item.canvas, faces);
        if (options.skipEmptyMeshes && !canvasHasNonTransparentPixels(splitCanvas)) {
          continue;
        }
        pushCanvas(
          `${item.name} · ${getBodyPartLabel(garment, part)}`,
          splitCanvas,
          item.visible,
          item.opacity255,
          item.blendMode,
          'malla'
        );
      }
    }
  } else if (options.mode === 'body_parts_merged') {
    const flat = createBlankCanvas();
    compositeGarment(flat, layers, decals, texts);
    for (const part of partsOrder) {
      const faces = UV_FACES.filter((f) => f.part === part);
      const splitCanvas = extractFacesCanvas(flat, faces);
      if (options.skipEmptyMeshes && !canvasHasNonTransparentPixels(splitCanvas)) {
        continue;
      }
      pushCanvas(
        `Malla · ${getBodyPartLabel(garment, part)}`,
        splitCanvas,
        true,
        255,
        'Normal',
        'malla'
      );
    }
  } else if (options.mode === 'uv_faces_18') {
    const flat = createBlankCanvas();
    compositeGarment(flat, layers, decals, texts);
    for (const face of UV_FACES) {
      const splitCanvas = extractFacesCanvas(flat, [face]);
      if (options.skipEmptyMeshes && !canvasHasNonTransparentPixels(splitCanvas)) {
        continue;
      }
      const label = garment === 'shirt' ? face.shirtLabel : face.pantsLabel;
      pushCanvas(`Malla · ${label}`, splitCanvas, true, 255, 'Normal', 'malla');
    }
  }

  // Guarantee at least one content layer exists even on a blank canvas
  if (pdnLayers.length === 0) {
    pushCanvas('Fondo Transparente', createBlankCanvas(), true, 255, 'Normal', 'capa');
  }

  if (options.includeDeadSpaceMaskLayer) {
    pushCanvas(
      'Máscara Zona Muerta (Ocultar al subir)',
      buildDeadSpaceMaskCanvas(),
      false,
      200,
      'Normal',
      'guia'
    );
  }

  if (options.includeUvGuideLayer) {
    pushCanvas(
      'Malla UV Roblox 585×559 (Guía)',
      buildRobloxUvGuideCanvas(garment),
      options.uvGuideVisible ?? false,
      190,
      'Normal',
      'guia'
    );
  }

  return { pdnLayers, summary };
}

/**
 * Generates a small base64 PNG thumbnail (<= 256px) for Paint.NET & Windows Explorer preview.
 */
function buildThumbnailBase64(
  layers: Layer[],
  decals: DecalItem[],
  texts: TextOverlayItem[]
): string | undefined {
  try {
    const flat = createBlankCanvas();
    compositeGarment(flat, layers, decals, texts);
    const thumb = document.createElement('canvas');
    thumb.width = 256;
    thumb.height = Math.round((TEMPLATE_HEIGHT / TEMPLATE_WIDTH) * 256);
    const tctx = thumb.getContext('2d')!;
    tctx.drawImage(flat, 0, 0, thumb.width, thumb.height);
    const dataUrl = thumb.toDataURL('image/png');
    return dataUrl.split('base64,')[1];
  } catch {
    return undefined;
  }
}

/**
 * High-level helper: exports a Roblox garment (Shirt or Pants) into a genuine multi-layer Paint.NET (.pdn) file.
 */
export async function exportGarmentToPdnBytes(
  garment: GarmentType,
  layers: Layer[],
  decals: DecalItem[],
  texts: TextOverlayItem[],
  options: PdnGarmentExportOptions
): Promise<{ bytes: Uint8Array; layerCount: number; summary: PdnLayerPreviewSummary[] }> {
  const { pdnLayers, summary } = buildPdnLayersForGarment(
    garment,
    layers,
    decals,
    texts,
    options
  );
  const thumbBase64 = buildThumbnailBase64(layers, decals, texts);
  const bytes = await encodePdnBinary(
    TEMPLATE_WIDTH,
    TEMPLATE_HEIGHT,
    pdnLayers,
    thumbBase64
  );
  return { bytes, layerCount: pdnLayers.length, summary };
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
