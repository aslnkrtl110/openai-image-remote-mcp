import express from "express";
import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import OpenAI from "openai";

const PORT = process.env.PORT || 3000;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const MCP_PATH_SECRET = process.env.MCP_PATH_SECRET || "change-this-secret";

const openai = new OpenAI({
  apiKey: OPENAI_API_KEY
});

function createMcpServer() {
  const server = new McpServer({
    name: "openai-image-generator",
    version: "1.0.0"
  });

  server.registerTool(
    "generate_image",
    {
      description:
        "Generate high-quality images with OpenAI GPT Image. Useful for luxury jewelry campaigns, editorial fashion visuals, product advertising, Instagram creatives, website visuals, moodboards, and realistic visual concepts.",
      inputSchema: {
        prompt: z
          .string()
          .min(10)
          .describe("Detailed image prompt. Describe subject, composition, lighting, style, camera, background, color palette, mood, and what should not appear."),

        size: z
          .enum(["1024x1024", "1024x1536", "1536x1024"])
          .default("1024x1536")
          .describe("Image size. Use 1024x1536 for vertical Instagram/editorial images."),

        quality: z
          .enum(["low", "medium", "high"])
          .default("high")
          .describe("Image quality. Use high for final brand visuals."),

        style_note: z
          .string()
          .optional()
          .describe("Optional brand/style note.")
      }
    },
    async ({ prompt, size = "1024x1536", quality = "high", style_note }) => {
      if (!OPENAI_API_KEY) {
        return {
          content: [
            {
              type: "text",
              text: "OPENAI_API_KEY is missing. Add it in Render Environment Variables."
            }
          ]
        };
      }

      try {
        const finalPrompt = `
${prompt}

${style_note ? `Additional style note: ${style_note}` : ""}

Important visual rules:
- Premium commercial image quality.
- Realistic lighting, shadows, reflections and material behavior.
- No random text unless explicitly requested.
- No unwanted logos unless explicitly requested.
- Clean, refined, high-end composition.
`.trim();

        const result = await openai.images.generate({
          model: "gpt-image-2",
          prompt: finalPrompt,
          size,
          quality,
          n: 1
        });

        const imageBase64 = result.data?.[0]?.b64_json;

        if (!imageBase64) {
          return {
            content: [
              {
                type: "text",
                text: "Image generation completed, but no base64 image data was returned."
              }
            ]
          };
        }

        return {
          content: [
            {
              type: "text",
              text:
                "Image generated successfully.\n\n" +
                `Model: gpt-image-2\n` +
                `Size: ${size}\n` +
                `Quality: ${quality}`
            },
            {
              type: "image",
              data: imageBase64,
              mimeType: "image/png"
            }
          ]
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text:
                "Image generation failed:\n\n" +
                `${error?.message || String(error)}`
            }
          ]
        };
      }
    }
  );

  server.registerTool(
    "generate_ask_diamond_visual",
    {
      description:
        "Generate a luxury Aşk Diamond style image with strong jewelry advertising direction.",
      inputSchema: {
        concept: z
          .string()
          .min(5)
          .describe("Main concept. Example: diamond ring on elegant hand, Mısır Çarşısı inspired luxury scene, editorial pink studio campaign."),

        format: z
          .enum(["instagram_vertical", "square", "horizontal"])
          .default("instagram_vertical")
          .describe("Output format."),

        extra_details: z
          .string()
          .optional()
          .describe("Optional additional direction.")
      }
    },
    async ({ concept, format = "instagram_vertical", extra_details }) => {
      if (!OPENAI_API_KEY) {
        return {
          content: [
            {
              type: "text",
              text: "OPENAI_API_KEY is missing. Add it in Render Environment Variables."
            }
          ]
        };
      }

      try {
        const size =
          format === "square"
            ? "1024x1024"
            : format === "horizontal"
              ? "1536x1024"
              : "1024x1536";

        const prompt = `
Create a premium luxury jewelry advertising visual for Aşk Diamond.

Concept:
${concept}

Brand direction:
- Romantic, refined and editorial.
- Aşk Diamond pink can be used subtly as background, light reflection, styling detail or atmosphere.
- High-end jewelry campaign feeling.
- Zara / Mango / Massimo Dutti inspired fashion mood, but more luxurious.
- Realistic diamond sparkle and clean product focus.
- Elegant model styling if a model is present.
- Jewelry must look realistic, premium, correctly scaled and naturally integrated with the lighting.
- No random text, no fake logo, no watermark.

${extra_details ? `Extra details: ${extra_details}` : ""}
`.trim();

        const result = await openai.images.generate({
          model: "gpt-image-2",
          prompt,
          size,
          quality: "high",
          n: 1
        });

        const imageBase64 = result.data?.[0]?.b64_json;

        if (!imageBase64) {
          return {
            content: [
              {
                type: "text",
                text: "Image generation completed, but no image data was returned."
              }
            ]
          };
        }

        return {
          content: [
            {
              type: "text",
              text:
                "Aşk Diamond visual generated successfully.\n\n" +
                `Format: ${format}\n` +
                `Size: ${size}\n` +
                `Quality: high`
            },
            {
              type: "image",
              data: imageBase64,
              mimeType: "image/png"
            }
          ]
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text:
                "Aşk Diamond visual generation failed:\n\n" +
                `${error?.message || String(error)}`
            }
          ]
        };
      }
    }
  );

  return server;
}

const app = express();

app.use(express.json({ limit: "50mb" }));

app.get("/", (req, res) => {
  res.status(200).send("OpenAI Image Remote MCP Server is running.");
});

app.get("/health", (req, res) => {
  res.status(200).json({
    ok: true,
    name: "openai-image-generator",
    transport: "streamable-http"
  });
});

const transports = {};

app.all("/mcp/:secret", async (req, res) => {
  const secret = req.params.secret;

  if (secret !== MCP_PATH_SECRET) {
    return res.status(404).json({
      error: "Not found"
    });
  }

  try {
    const sessionId = req.headers["mcp-session-id"];
    let transport;

    if (sessionId && transports[sessionId]) {
      transport = transports[sessionId];
    } else if (!sessionId && req.method === "POST" && isInitializeRequest(req.body)) {
      transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (newSessionId) => {
          transports[newSessionId] = transport;
        }
      });

      transport.onclose = () => {
        if (transport.sessionId) {
          delete transports[transport.sessionId];
        }
      };

      const mcpServer = createMcpServer();
      await mcpServer.connect(transport);
    } else {
      return res.status(400).json({
        jsonrpc: "2.0",
        error: {
          code: -32000,
          message: "Bad Request: No valid MCP session ID"
        },
        id: null
      });
    }

    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error("MCP request error:", error);

    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: "Internal server error"
        },
        id: null
      });
    }
  }
});

app.listen(PORT, () => {
  console.log(`OpenAI Image Remote MCP Server running on port ${PORT}`);
  console.log(`MCP endpoint: /mcp/${MCP_PATH_SECRET}`);
});
