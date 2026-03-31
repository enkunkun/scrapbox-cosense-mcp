import { handleReplaceContent } from '@/routes/handlers/replace-content.js';

jest.mock('@/utils/markdown-converter.js', () => ({
  convertMarkdownToScrapbox: jest.fn((text) => Promise.resolve(text))
}));
jest.mock('@cosense/std/websocket', () => ({
  patch: jest.fn()
}));

let mockedPatch: jest.MockedFunction<typeof import('@cosense/std/websocket').patch>;
beforeAll(async () => {
  const websocketModule = await import('@cosense/std/websocket');
  mockedPatch = websocketModule.patch as jest.MockedFunction<typeof import('@cosense/std/websocket').patch>;
});

describe('handleReplaceContent', () => {
  const mockProjectName = 'test-project';
  const mockCosenseSid = 'test-sid';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('エラーケース', () => {
    it('COSENSE_SIDが未設定の場合にエラーを返す', async () => {
      const params = {
        pageTitle: 'Test Page',
        newContent: 'new content',
      };

      const result = await handleReplaceContent(mockProjectName, undefined, params);

      expect(result).toEqual({
        content: [{
          type: "text",
          text: expect.stringContaining('Authentication required')
        }],
        isError: true
      });
    });

    it('patch が Result.Err を返した場合にエラーレスポンスを返す', async () => {
      mockedPatch.mockResolvedValue({ ok: false, val: null, err: 'DisconnectReason' } as any);

      const params = {
        pageTitle: 'Test Page',
        newContent: 'new content',
      };
      const result = await handleReplaceContent(mockProjectName, mockCosenseSid, params);

      expect(result.isError).toBe(true);
      expect(result.content[0]?.text).toContain('WebSocket patch failed');
    });

    it('WebSocket APIでエラーが発生した場合にエラーレスポンスを返す', async () => {
      mockedPatch.mockRejectedValue(new Error('WebSocket error'));

      const params = {
        pageTitle: 'Test Page',
        newContent: 'new content',
      };
      const result = await handleReplaceContent(mockProjectName, mockCosenseSid, params);

      expect(result.isError).toBe(true);
      expect(result.content[0]?.text).toContain('WebSocket error');
    });
  });

  describe('正常ケース', () => {
    test('タイトル行を保持して本文を差し替えること', async () => {
      let capturedResult: any[] = [];
      mockedPatch.mockImplementation(async (_project, _title, updateFn) => {
        const mockLines = [
          { text: 'Test Page', id: 'l1' },
          { text: 'old line 1', id: 'l2' },
          { text: 'old line 2', id: 'l3' },
        ] as any;
        capturedResult = updateFn(mockLines) as any;
        return { ok: true, val: 'commitId', err: null };
      });

      const params = {
        pageTitle: 'Test Page',
        newContent: 'new line 1\nnew line 2\nnew line 3',
        format: 'scrapbox' as const,
      };
      const result = await handleReplaceContent(mockProjectName, mockCosenseSid, params);

      // タイトル行が保持されていること
      expect(capturedResult[0]?.text).toBe('Test Page');
      // 新しい内容に差し替わっていること
      expect(capturedResult[1]?.text).toBe('new line 1');
      expect(capturedResult[2]?.text).toBe('new line 2');
      expect(capturedResult[3]?.text).toBe('new line 3');
      // 合計4行（タイトル + 新コンテンツ3行）
      expect(capturedResult).toHaveLength(4);
      // 旧コンテンツが残っていないこと
      expect(capturedResult.find((l: any) => l.text === 'old line 1')).toBeUndefined();

      expect(result.content[0]?.text).toContain('Successfully replaced page content');
      expect(result.content[0]?.text).toContain('Original lines: 2');
      expect(result.content[0]?.text).toContain('New lines: 3');
    });

    test('マークダウン変換が行われること', async () => {
      const { convertMarkdownToScrapbox } = await import('@/utils/markdown-converter.js');
      const mockedConvert = convertMarkdownToScrapbox as jest.MockedFunction<typeof convertMarkdownToScrapbox>;

      mockedConvert.mockResolvedValue('converted content');
      mockedPatch.mockResolvedValue({ ok: true, val: 'commitId', err: null });

      const params = {
        pageTitle: 'Test Page',
        newContent: '# Header\nContent',
      };

      await handleReplaceContent(mockProjectName, mockCosenseSid, params);

      expect(mockedConvert).toHaveBeenCalledWith('# Header\nContent', {
        convertNumberedLists: false
      });
    });

    test('scrapboxフォーマット指定時にマークダウン変換をスキップすること', async () => {
      const { convertMarkdownToScrapbox } = await import('@/utils/markdown-converter.js');
      const mockedConvert = convertMarkdownToScrapbox as jest.MockedFunction<typeof convertMarkdownToScrapbox>;

      mockedConvert.mockClear();
      mockedPatch.mockResolvedValue({ ok: true, val: 'commitId', err: null });

      const params = {
        pageTitle: 'Test Page',
        newContent: ' scrapbox native content',
        format: 'scrapbox' as const,
      };

      await handleReplaceContent(mockProjectName, mockCosenseSid, params);

      expect(mockedConvert).not.toHaveBeenCalled();
    });

    test('compactモードで簡潔なレスポンスを返すこと', async () => {
      mockedPatch.mockImplementation(async (_project, _title, updateFn) => {
        const mockLines = [
          { text: 'Test Page', id: 'l1' },
          { text: 'old', id: 'l2' },
        ] as any;
        updateFn(mockLines);
        return { ok: true, val: 'commitId', err: null };
      });

      const params = {
        pageTitle: 'Test Page',
        newContent: 'new',
        format: 'scrapbox' as const,
        compact: true,
      };
      const result = await handleReplaceContent(mockProjectName, mockCosenseSid, params);

      expect(result.content[0]?.text).toBe('replaced: Test Page (1 → 1 lines)');
    });
  });
});
