import { AgentToolInterface } from '@gitroom/nestjs-libraries/chat/agent.tool.interface';
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { Injectable } from '@nestjs/common';
import { checkAuth } from '@gitroom/nestjs-libraries/chat/auth.context';
import { WebReaderService } from '@gitroom/nestjs-libraries/integrations/social/browser-bot/web-reader.service';

@Injectable()
export class WebBrowseTool implements AgentToolInterface {
  constructor(private _webReaderService: WebReaderService) {}
  name = 'webBrowseTool';
  optionalOnSelfHosted = true;

  run() {
    return createTool({
      id: 'webBrowseTool',
      description: `Read and extract the clean content (title, meta description, og:image, and main text up to 8000 characters) from a public http(s) webpage URL using the headless browser.
Use this whenever the user shares a link (article, blog post, product page, landing page) and wants you to read, summarize, analyze, or turn it into social media posts.
Local/private URLs are blocked for security. If the shared browser is busy publishing a social post (error starts with "browser_busy"), inform the user or retry after a few seconds.`,
      mcp: {
        annotations: {
          title: 'Browse Public Web Page',
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: true,
        },
      },
      inputSchema: z.object({
        url: z
          .string()
          .url()
          .describe('The public http(s) URL of the webpage to read'),
      }),
      outputSchema: z.object({
        url: z.string().optional(),
        title: z.string().optional(),
        description: z.string().optional(),
        image: z.string().optional(),
        content: z.string().optional(),
        truncated: z.boolean().optional(),
        error: z.string().optional(),
      }),
      execute: async (inputData, context) => {
        checkAuth(inputData, context);
        return this._webReaderService.browse(inputData.url);
      },
    });
  }
}
