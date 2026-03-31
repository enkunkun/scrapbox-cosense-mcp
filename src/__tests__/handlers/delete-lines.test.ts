import { handleDeleteLines } from '@/routes/handlers/delete-lines.js';

jest.mock('@cosense/std/websocket', () => ({
  patch: jest.fn()
}));

let mockedPatch: jest.MockedFunction<typeof import('@cosense/std/websocket').patch>;
beforeAll(async () => {
  const websocketModule = await import('@cosense/std/websocket');
  mockedPatch = websocketModule.patch as jest.MockedFunction<typeof import('@cosense/std/websocket').patch>;
});

describe('handleDeleteLines', () => {
  const mockProjectName = 'test-project';
  const mockCosenseSid = 'test-sid';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('エラーケース', () => {
    it('COSENSE_SIDが未設定の場合にエラーを返す', async () => {
      const params = {
        pageTitle: 'Test Page',
        lineTexts: ['line to delete'],
      };

      const result = await handleDeleteLines(mockProjectName, undefined, params);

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
        lineTexts: ['line to delete'],
      };
      const result = await handleDeleteLines(mockProjectName, mockCosenseSid, params);

      expect(result.isError).toBe(true);
      expect(result.content[0]?.text).toContain('WebSocket patch failed');
    });
  });

  describe('正常ケース', () => {
    test('指定した行が削除されること', async () => {
      let capturedResult: any[] = [];
      mockedPatch.mockImplementation(async (_project, _title, updateFn) => {
        const mockLines = [
          { text: 'Title', id: 'l1' },
          { text: 'keep this', id: 'l2' },
          { text: 'delete this', id: 'l3' },
          { text: 'keep this too', id: 'l4' },
        ] as any;
        capturedResult = updateFn(mockLines) as any;
        return { ok: true, val: 'commitId', err: null };
      });

      const params = {
        pageTitle: 'Test Page',
        lineTexts: ['delete this'],
      };
      const result = await handleDeleteLines(mockProjectName, mockCosenseSid, params);

      expect(capturedResult).toHaveLength(3);
      expect(capturedResult[0]?.text).toBe('Title');
      expect(capturedResult[1]?.text).toBe('keep this');
      expect(capturedResult[2]?.text).toBe('keep this too');

      expect(result.content[0]?.text).toContain('Deleted lines: 1');
    });

    test('複数行を同時に削除できること', async () => {
      let capturedResult: any[] = [];
      mockedPatch.mockImplementation(async (_project, _title, updateFn) => {
        const mockLines = [
          { text: 'Title', id: 'l1' },
          { text: 'line A', id: 'l2' },
          { text: 'line B', id: 'l3' },
          { text: 'line C', id: 'l4' },
          { text: 'line D', id: 'l5' },
        ] as any;
        capturedResult = updateFn(mockLines) as any;
        return { ok: true, val: 'commitId', err: null };
      });

      const params = {
        pageTitle: 'Test Page',
        lineTexts: ['line B', 'line D'],
      };
      const result = await handleDeleteLines(mockProjectName, mockCosenseSid, params);

      expect(capturedResult).toHaveLength(3);
      expect(capturedResult.map((l: any) => l.text)).toEqual(['Title', 'line A', 'line C']);
      expect(result.content[0]?.text).toContain('Deleted lines: 2');
    });

    test('タイトル行は削除されないこと', async () => {
      let capturedResult: any[] = [];
      mockedPatch.mockImplementation(async (_project, _title, updateFn) => {
        const mockLines = [
          { text: 'Title', id: 'l1' },
          { text: 'content', id: 'l2' },
        ] as any;
        capturedResult = updateFn(mockLines) as any;
        return { ok: true, val: 'commitId', err: null };
      });

      const params = {
        pageTitle: 'Test Page',
        lineTexts: ['Title'],
      };
      await handleDeleteLines(mockProjectName, mockCosenseSid, params);

      // タイトル行は保持される
      expect(capturedResult[0]?.text).toBe('Title');
      expect(capturedResult).toHaveLength(2);
    });

    test('完全一致でのみ削除されること（部分一致しない）', async () => {
      let capturedResult: any[] = [];
      mockedPatch.mockImplementation(async (_project, _title, updateFn) => {
        const mockLines = [
          { text: 'Title', id: 'l1' },
          { text: 'my TODO list', id: 'l2' },
          { text: 'TODO', id: 'l3' },
          { text: 'other', id: 'l4' },
        ] as any;
        capturedResult = updateFn(mockLines) as any;
        return { ok: true, val: 'commitId', err: null };
      });

      const params = {
        pageTitle: 'Test Page',
        lineTexts: ['TODO'],
      };
      const result = await handleDeleteLines(mockProjectName, mockCosenseSid, params);

      // "TODO" は完全一致で削除、"my TODO list" は残る
      expect(capturedResult).toHaveLength(3);
      expect(capturedResult[1]?.text).toBe('my TODO list');
      expect(result.content[0]?.text).toContain('Deleted lines: 1');
    });

    test('compactモードで簡潔なレスポンスを返すこと', async () => {
      mockedPatch.mockImplementation(async (_project, _title, updateFn) => {
        const mockLines = [
          { text: 'Title', id: 'l1' },
          { text: 'delete me', id: 'l2' },
        ] as any;
        updateFn(mockLines);
        return { ok: true, val: 'commitId', err: null };
      });

      const params = {
        pageTitle: 'Test Page',
        lineTexts: ['delete me'],
        compact: true,
      };
      const result = await handleDeleteLines(mockProjectName, mockCosenseSid, params);

      expect(result.content[0]?.text).toBe('deleted: 1 lines from Test Page');
    });
  });
});
