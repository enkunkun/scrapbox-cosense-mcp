import { patch } from '@cosense/std/websocket';
import type { BaseLine } from '@cosense/types/rest';
import { formatError, stringifyError } from '../../utils/format.js';

export interface DeleteLinesParams {
  pageTitle: string;
  lineTexts: string[];
  projectName?: string | undefined;
  compact?: boolean | undefined;
}

export async function handleDeleteLines(
  defaultProjectName: string,
  cosenseSid: string | undefined,
  params: DeleteLinesParams
) {
  try {
    const projectName = params.projectName || defaultProjectName;

    if (!cosenseSid) {
      return formatError('Authentication required: COSENSE_SID is needed for page editing', {
        Operation: 'delete_lines',
        Project: projectName,
        Page: params.pageTitle,
        Timestamp: new Date().toISOString(),
      }, params.compact);
    }

    const textsToDelete = new Set(params.lineTexts);
    let deletedCount = 0;

    const result = await patch(projectName, params.pageTitle, (lines: BaseLine[]) => {
      return lines.filter((line, index) => {
        // Always keep title line (index 0)
        if (index === 0) return true;
        if (textsToDelete.has(line.text)) {
          deletedCount++;
          return false;
        }
        return true;
      });
    }, {
      sid: cosenseSid
    });

    if (!result.ok) {
      throw new Error(`WebSocket patch failed: ${stringifyError(result.err)}`);
    }

    if (params.compact) {
      return {
        content: [{
          type: "text",
          text: `deleted: ${deletedCount} lines from ${params.pageTitle}`
        }]
      };
    }

    return {
      content: [{
        type: "text",
        text: [
          'Successfully deleted lines from page',
          `Operation: delete_lines`,
          `Project: ${projectName}`,
          `Page: ${params.pageTitle}`,
          `Deleted lines: ${deletedCount}`,
          `Requested deletions: ${params.lineTexts.length}`,
          `Timestamp: ${new Date().toISOString()}`
        ].join('\n')
      }]
    };

  } catch (error) {
    return formatError(
      error instanceof Error ? error.message : 'Unknown error',
      {
        Operation: 'delete_lines',
        Project: params.projectName || defaultProjectName,
        Page: params.pageTitle,
        Timestamp: new Date().toISOString(),
      },
      params.compact
    );
  }
}
