#!/usr/bin/env node
/**
 * BloxAtelier Studio — Local MCP Server (Model Context Protocol, stdio JSON-RPC 2.0)
 * Zero external dependencies. Bridges Antigravity Desktop / Claude Desktop / Cursor
 * directly to a running BloxAtelier Studio PC instance via http://127.0.0.1:47821.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const BRIDGE_URL = process.env.BLOX_ATELIER_MCP_URL || 'http://127.0.0.1:47821';
const SERVER_INFO = {
  name: 'blox-atelier-studio',
  version: '1.8.0',
};

const TOOLS = [
  {
    name: 'get_studio_state',
    description:
      'Returns the live state of BloxAtelier Studio: project name, active garment (shirt/pants), colors (primary, secondary, avatar skinColor), layer stacks for shirt & pants, Roblox Upload Validator score/issues, and standard 585x559 UV face coordinates.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'capture_previews',
    description:
      'Captures live PNG previews directly from BloxAtelier Studio so you can visually inspect the 2D 585x559 Shirt/Pants templates and the 3D R6/R15 Avatar viewport.',
    inputSchema: {
      type: 'object',
      properties: {
        includeShirt2D: {
          type: 'boolean',
          description: 'Include the composited 585x559 2D Shirt template PNG (default true).',
        },
        includePants2D: {
          type: 'boolean',
          description: 'Include the composited 585x559 2D Pants template PNG (default false).',
        },
        includeAvatar3D: {
          type: 'boolean',
          description: 'Include a live screenshot of the 3D R6/R15 Avatar preview (default true).',
        },
      },
    },
  },
  {
    name: 'apply_clean_r6_blueprint',
    description:
      'Synthesizes a clean, seam-free, 100%-validated 2D Roblox R6 Shirt + Pants outfit (585x559) directly into BloxAtelier Studio using a structured outfit blueprint.',
    inputSchema: {
      type: 'object',
      properties: {
        summary: { type: 'string', description: 'Short label for the outfit.' },
        upperStyle: {
          type: 'string',
          enum: [
            'vest_corset',
            'crop_top',
            'hoodie',
            'jacket',
            'dress_shirt',
            'tshirt',
            'sweater',
          ],
        },
        neckline: {
          type: 'string',
          enum: ['collar_bow', 'sweetheart', 'v_neck', 'crew', 'collared', 'strapless'],
        },
        sleeveStyle: {
          type: 'string',
          enum: ['long_gloves', 'long_sleeve', 'short_sleeve', 'off_shoulder', 'sleeveless'],
        },
        bottomStyle: {
          type: 'string',
          enum: ['shorts_stockings', 'skirt_socks', 'jeans', 'cargo_pants', 'shorts'],
        },
        primaryFabric: { type: 'string', description: 'Hex color for main top fabric (e.g. #262930).' },
        secondaryFabric: { type: 'string', description: 'Hex color for bottom/secondary fabric (e.g. #1e222a).' },
        trimColor: { type: 'string', description: 'Hex color for lace/collar trim (e.g. #f5f5f7).' },
        accentColor: { type: 'string', description: 'Hex color for bow/ribbon/buttons (e.g. #dc2626).' },
        shoeColor: { type: 'string', description: 'Hex color for boots/shoes (e.g. #191b20).' },
        bodyColor: { type: 'string', description: 'Hex color for avatar body skin/fur (e.g. #b99374).' },
        cropHeight: { type: 'number', description: '0.56..1.0 torso height coverage (default 0.92).' },
        gloveStartY: { type: 'number', description: '0.16..0.72 start height on arm for long gloves (default 0.42).' },
        stockingStartY: { type: 'number', description: '0.16..0.72 start height on leg for stockings (default 0.36).' },
        accessories: {
          type: 'object',
          properties: {
            bowTie: { type: 'boolean' },
            collarTrim: { type: 'boolean' },
            chestBadge: { type: 'boolean' },
            laceTrim: { type: 'boolean' },
            frontButtonsOrLace: { type: 'boolean' },
            waistBelt: { type: 'boolean' },
            thighGarters: { type: 'boolean' },
            bootsOrShoes: { type: 'boolean' },
          },
        },
        includeBodyShading: { type: 'boolean' },
      },
      required: ['upperStyle', 'bottomStyle', 'primaryFabric', 'secondaryFabric'],
    },
  },
  {
    name: 'draw_vector_layer',
    description:
      'Draws crisp vector shapes onto a new or existing layer of the 585x559 Roblox template (shirt or pants). Coordinates are in template pixels (0..585 x 0..559). Dead space outside valid Roblox UV faces is automatically kept transparent.',
    inputSchema: {
      type: 'object',
      properties: {
        garment: {
          type: 'string',
          enum: ['shirt', 'pants'],
          description: 'Target garment (default: currently active garment).',
        },
        layerName: {
          type: 'string',
          description: 'Name of the layer to create or update (default: "MCP Detalle").',
        },
        replaceLayer: {
          type: 'boolean',
          description: 'If true and a layer with layerName exists, clear and redraw it; otherwise create a new layer.',
        },
        blendMode: {
          type: 'string',
          enum: ['source-over', 'multiply', 'screen', 'overlay', 'soft-light'],
        },
        opacity: { type: 'number', minimum: 0, maximum: 1 },
        commands: {
          type: 'array',
          description: 'List of 2D vector drawing commands.',
          items: {
            type: 'object',
            properties: {
              op: {
                type: 'string',
                enum: [
                  'rect',
                  'roundRect',
                  'ellipse',
                  'polygon',
                  'line',
                  'text',
                  'clearRect',
                  'cutoutEllipse',
                  'lace',
                ],
              },
              x: { type: 'number' },
              y: { type: 'number' },
              w: { type: 'number' },
              h: { type: 'number' },
              x2: { type: 'number' },
              y2: { type: 'number' },
              rx: { type: 'number' },
              ry: { type: 'number' },
              radius: { type: 'number' },
              points: {
                type: 'array',
                items: {
                  type: 'array',
                  items: { type: 'number' },
                },
              },
              fill: { type: 'string' },
              stroke: { type: 'string' },
              lineWidth: { type: 'number' },
              alpha: { type: 'number' },
              text: { type: 'string' },
              fontSize: { type: 'number' },
              bold: { type: 'boolean' },
              spacing: { type: 'number' },
              direction: { type: 'string', enum: ['up', 'down'] },
            },
            required: ['op'],
          },
        },
      },
      required: ['commands'],
    },
  },
  {
    name: 'set_studio_options',
    description:
      'Changes studio settings in real time: switch between shirt and pants, update projectName, avatar skinColor, brush primary/secondary colors, or clean dead-space pixels.',
    inputSchema: {
      type: 'object',
      properties: {
        garment: { type: 'string', enum: ['shirt', 'pants'] },
        projectName: { type: 'string' },
        skinColor: { type: 'string' },
        primaryColor: { type: 'string' },
        secondaryColor: { type: 'string' },
        cleanDeadSpace: { type: 'boolean' },
      },
    },
  },
  {
    name: 'export_roblox_png',
    description:
      'Exports the composited 585x559 Roblox PNG for shirt or pants. Optionally saves directly to outputPath on disk and also returns the PNG preview.',
    inputSchema: {
      type: 'object',
      properties: {
        garment: { type: 'string', enum: ['shirt', 'pants'] },
        outputPath: {
          type: 'string',
          description: 'Optional absolute local file path where the 585x559 PNG will be written.',
        },
      },
    },
  },
];

function callBridge(method, params) {
  return new Promise((resolve, reject) => {
    const parsed = new URL('/rpc', BRIDGE_URL);
    const body = JSON.stringify({ method, params: params || {} });
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || 47821,
        path: parsed.pathname,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
        },
        timeout: 20000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (d) => chunks.push(d));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          try {
            const json = JSON.parse(raw);
            if (!json.ok) {
              reject(new Error(json.error || `Bridge HTTP ${res.statusCode}`));
            } else {
              resolve(json.data);
            }
          } catch (err) {
            reject(new Error(`Invalid JSON from BloxAtelier bridge: ${raw.slice(0, 160)}`));
          }
        });
      }
    );
    req.on('error', (err) => {
      reject(
        new Error(
          `No se pudo conectar con BloxAtelier Studio en ${BRIDGE_URL} (${err.code || err.message}). Asegúrate de que BloxAtelier Studio esté abierto en tu PC.`
        )
      );
    });
    req.on('timeout', () => {
      req.destroy(new Error('Timeout esperando respuesta de BloxAtelier Studio'));
    });
    req.write(body);
    req.end();
  });
}

function sendMessage(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

function sendResult(id, result) {
  sendMessage({ jsonrpc: '2.0', id, result });
}

function sendError(id, code, message) {
  sendMessage({ jsonrpc: '2.0', id, error: { code, message } });
}

function stripDataUrlPrefix(dataUrl) {
  return String(dataUrl || '').replace(/^data:image\/\w+;base64,/, '');
}

async function handleToolCall(name, args) {
  if (name === 'capture_previews') {
    const data = await callBridge('capture_previews', args || {});
    const content = [
      {
        type: 'text',
        text: JSON.stringify(
          {
            projectName: data.projectName,
            garment: data.garment,
            skinColor: data.skinColor,
            validationScore: data.validationScore,
          },
          null,
          2
        ),
      },
    ];
    if (data.shirt2D) {
      content.push({
        type: 'image',
        data: stripDataUrlPrefix(data.shirt2D),
        mimeType: 'image/png',
      });
    }
    if (data.pants2D) {
      content.push({
        type: 'image',
        data: stripDataUrlPrefix(data.pants2D),
        mimeType: 'image/png',
      });
    }
    if (data.avatar3D) {
      content.push({
        type: 'image',
        data: stripDataUrlPrefix(data.avatar3D),
        mimeType: 'image/png',
      });
    }
    return { content };
  }

  if (name === 'export_roblox_png') {
    const data = await callBridge('export_roblox_png', args || {});
    let savedTo = null;
    if (args && args.outputPath && data.pngDataUrl) {
      const target = path.resolve(args.outputPath);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, Buffer.from(stripDataUrlPrefix(data.pngDataUrl), 'base64'));
      savedTo = target;
    }
    const content = [
      {
        type: 'text',
        text: JSON.stringify(
          {
            garment: data.garment,
            width: 585,
            height: 559,
            validationScore: data.validationScore,
            savedTo,
          },
          null,
          2
        ),
      },
    ];
    if (data.pngDataUrl) {
      content.push({
        type: 'image',
        data: stripDataUrlPrefix(data.pngDataUrl),
        mimeType: 'image/png',
      });
    }
    return { content };
  }

  const data = await callBridge(name, args || {});
  return {
    content: [
      {
        type: 'text',
        text: typeof data === 'string' ? data : JSON.stringify(data, null, 2),
      },
    ],
  };
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    return;
  }

  const { id, method, params } = req;

  // Notifications have no id
  if (id === undefined || id === null) {
    return;
  }

  try {
    if (method === 'initialize') {
      sendResult(id, {
        protocolVersion: '2024-11-05',
        capabilities: {
          tools: {},
        },
        serverInfo: SERVER_INFO,
      });
      return;
    }

    if (method === 'ping') {
      sendResult(id, {});
      return;
    }

    if (method === 'tools/list') {
      sendResult(id, { tools: TOOLS });
      return;
    }

    if (method === 'tools/call') {
      const toolName = params && params.name;
      const toolArgs = (params && params.arguments) || {};
      if (!TOOLS.some((t) => t.name === toolName)) {
        sendResult(id, {
          isError: true,
          content: [{ type: 'text', text: `Herramienta desconocida: ${toolName}` }],
        });
        return;
      }
      try {
        const result = await handleToolCall(toolName, toolArgs);
        sendResult(id, result);
      } catch (err) {
        sendResult(id, {
          isError: true,
          content: [{ type: 'text', text: String(err && err.message ? err.message : err) }],
        });
      }
      return;
    }

    sendError(id, -32601, `Method not found: ${method}`);
  } catch (err) {
    sendError(id, -32603, String(err && err.message ? err.message : err));
  }
});
