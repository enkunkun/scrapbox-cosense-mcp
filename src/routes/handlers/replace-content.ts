import { patch } from '@cosense/std/websocket';
import type { BaseLine } from '@cosense/types/rest';
import { convertMarkdownToScrapbox } from '../../utils/markdown-converter.js';
import { formatError, stringifyError } from '../../utils/format.js';

export interface ReplaceContentParams {
  pageTitle: string;
  newContent: string;
  projectName?: string | undefined;
  format?: "markdown" | "scrapbox" | undefined;
  compact?: boolean | undefined;
}

export async function handleReplaceContent(
  defaultProjectName: string,
  cosenseSid: string | undefined,
  params: ReplaceContentParams
) {
  try {
    const projectName = params.projectName || defaultProjectName;

    if (!cosenseSid) {
      return formatError('Authentication required: COSENSE_SID is needed for page editing', {
        Operation: 'replace_content',
        Project: projectName,
        Page: params.pageTitle,
        Timestamp: new Date().toISOString(),
      }, params.compact);
    }

    const convertNumberedLists = process.env.COSENSE_CONVERT_NUMBERED_LISTS === 'true';

    let convertedContent: string;
    if (params.format === 'scrapbox') {
      convertedContent = params.newContent;
    } else {
      convertedContent = await convertMarkdownToScrapbox(params.newContent, { convertNumberedLists });
    }

    let originalLineCount = 0;
    const result = await patch(projectName, params.pageTitle, (lines: BaseLine[]) => {
      originalLineCount = lines.length;
      const titleLine = lines[0] ?? { text: params.pageTitle };
      const newLines = convertedContent.split('\n').map(text => ({ text }));
      return [titleLine, ...newLines];
    }, {
      sid: cosenseSid
    });

    if (!result.ok) {
      throw new Error(`WebSocket patch failed: ${stringifyError(result.err)}`);
    }

    const newLineCount = convertedContent.split('\n').length;

    if (params.compact) {
      return {
        content: [{
          type: "text",
          text: `replaced: ${params.pageTitle} (${originalLineCount - 1} → ${newLineCount} lines)`
        }]
      };
    }

    return {
      content: [{
        type: "text",
        text: [
          'Successfully replaced page content',
          `Operation: replace_content`,
          `Project: ${projectName}`,
          `Page: ${params.pageTitle}`,
          `Original lines: ${originalLineCount - 1} (excluding title)`,
          `New lines: ${newLineCount}`,
          `Timestamp: ${new Date().toISOString()}`
        ].join('\n')
      }]
    };

  } catch (error) {
    return formatError(
      error instanceof Error ? error.message : 'Unknown error',
      {
        Operation: 'replace_content',
        Project: params.projectName || defaultProjectName,
        Page: params.pageTitle,
        Timestamp: new Date().toISOString(),
      },
      params.compact
    );
  }
}
