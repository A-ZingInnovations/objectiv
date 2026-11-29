/**
 * ScmPanel.tsx — VS Code-style Source Control panel.
 * Shows working tree changes, staging, commits, blame, stash, branches, and logs.
 * Drives git operations via desktopWorkspace IPC handlers.
 */
import {useCallback, useEffect, useMemo, useState} from 'react';
import {gitBlame, gitBranchList, gitCheckout, gitCreateBranch, gitFetchSnapshot, gitPull, gitPush, gitReset, gitRestoreWorktree, gitStageAll, gitStagePath, gitStashApply, gitStashDrop, gitStashList, gitStashPush, gitUnstagePath, gitLog, isElectronDesktop, type GitSnapshot} from '../desktopWorkspace';
import ScmGitToolbar, { type ScmGitAction } from './ScmGitToolbar';
import FileTypeIcon from './FileTypeIcon';
import {gitStatusCode, splitGitChanges, type GitChangeRow} from '../scmGit';
import SideBarOpenFolderHint from './SideBarOpenFolderHint';

const basename = (p: string) => p.split('/').pop() ?? p;
const dirname = (p: string) => {
  const slash = p.lastIndexOf('/');
  return slash < 0 ? '.' : p.slice(0, slash);
};

export default function ScmPanel({
  workspaceRoot,
  onRefresh,
  onOpenFolder,
}: {
  workspaceRoot: string | null;
  onRefresh: () => void;
  onOpenFolder?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<GitSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [stagedOpen, setStagedOpen] = useState(false);
  const [changesOpen, setChangesOpen] = useState(false);

  // Stash state
  const [stashList, setStashList] = useState<string[]>([]);
  const [stashOpen, setStashOpen] = useState(false);
  const [stashBusy, setStashBusy] = useState(false);
  const [stashMsg, setStashMsg] = useState('');

  // Blame state
  const [blameFile, setBlameFile] = useState<string | null>(null);
  const [, setBlameLines] = useState<{ line: number; author: string; date: string; hash: string }[]>([]);
  const [, setBlameBusy] = useState(false);

  // Branch state
  const [branchList, setBranchList] = useState<string[]>([]);
  const [branchOpen, setBranchOpen] = useState(false);
  const [branchBusy, setBranchBusy] = useState(false);
  const [newBranchName, setNewBranchName] = useState('');

  // Log state
  const [logOpen, setLogOpen] = useState(false);
  const [commits, setCommits] = useState<string[]>([]);

  const loadSnapshot = useCallback(async () => {
    if (!workspaceRoot || !isElectronDesktop()) {
      setSnapshot(null);
      return;
    }
    setLoading(true);
    try {
      const snap = await gitFetchSnapshot(workspaceRoot);
      setSnapshot(snap);
      setError(null);
    } catch (e) {
      setSnapshot(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [workspaceRoot]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const afterGitAction = useCallback(async () => {
    await loadSnapshot();
    onRefresh();
  }, [loadSnapshot, onRefresh]);

  const runGit = useCallback(async (fn: () => Promise<void>) => {
    if (!workspaceRoot || !isElectronDesktop()) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
      await afterGitAction();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [workspaceRoot, afterGitAction, loadSnapshot, onRefresh]);

  const { staged, unstaged } = useMemo(
    () => splitGitChanges(snapshot?.changes ?? []),
    [snapshot?.changes],
  );

  const stagePath = useCallback(
    async (relPath: string) => {
      if (!workspaceRoot || !isElectronDesktop()) return;
      await runGit(async () => {
        await gitStagePath(workspaceRoot, relPath);
      });
    },
    [workspaceRoot, runGit],
  );

  const unstagePath = useCallback(
    async (relPath: string) => {
      if (!workspaceRoot || !isElectronDesktop()) return;
      await runGit(async () => {
        await gitUnstagePath(workspaceRoot, relPath);
      });
    },
    [workspaceRoot, runGit],
  );

  const restoreWorktree = useCallback(
    async (relPath: string) => {
      if (!workspaceRoot || !isElectronDesktop()) return;
      await runGit(async () => {
        await gitRestoreWorktree(workspaceRoot, relPath);
      });
    },
    [workspaceRoot, runGit],
  );

  const blameFilePath = useCallback(async (relPath: string) => {
    if (!workspaceRoot || !isElectronDesktop()) return;
    setBlameBusy(true);
    setError(null);
    try {
      const out = await gitBlame(workspaceRoot, relPath, 1, 9999);
      const lines = out.split('\n').filter(Boolean);
      const parsed: { line: number; author: string; date: string; hash: string }[] = [];
      let current: { author: string; date: string; hash: string } | null = null;
      for (const l of lines) {
        if (l.startsWith('author ')) {
          current = { author: l.slice(7).trim(), date: '', hash: '' };
        } else if (l.startsWith('author-date ')) {
          if (current) current.date = l.slice(12).trim();
        } else if (/^[0-9a-f]{5,40} [0-9]+ [0-9]+ [0-9]+$/.test(l.trim())) {
          const parts = l.trim().split(/\s+/);
          if (current && parts[0]) {
            current.hash = parts[0];
            const lineNum = parseInt(parts[2], 10);
            if (!isNaN(lineNum)) {
              parsed.push({ line: lineNum, author: current.author, date: current.date, hash: current.hash });
              current = null;
            }
          }
        }
      }
      setBlameLines(parsed);
      setBlameFile(relPath);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBlameBusy(false);
    }
  }, [workspaceRoot]);

  const loadGitBranches = useCallback(async () => {
    if (!workspaceRoot || !isElectronDesktop()) return;
    setBranchBusy(true);
    try {
      const out = await gitBranchList(workspaceRoot);
      setBranchList(out.split('\n').filter(Boolean));
    } catch {
      /* ignore */
    } finally {
      setBranchBusy(false);
    }
  }, [workspaceRoot]);

  const loadStash = useCallback(async () => {
    if (!workspaceRoot || !isElectronDesktop()) return;
    setStashBusy(true);
    try {
      const out = await gitStashList(workspaceRoot);
      setStashList(out.split('\n').filter(Boolean));
    } catch {
      /* ignore */
    } finally {
      setStashBusy(false);
    }
  }, [workspaceRoot]);

  const loadGitLog = useCallback(async () => {
    if (!workspaceRoot || !isElectronDesktop()) return;
    setBusy(true);
    setError(null);
    try {
      const out = await gitLog(workspaceRoot, 50);
      setCommits(out.split('\n').filter(Boolean));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [workspaceRoot]);

  const switchBranch = useCallback(async (branchRef: string) => {
    if (!workspaceRoot || !isElectronDesktop()) return;
    setBusy(true);
    try {
      await gitCheckout(workspaceRoot, branchRef);
      await loadSnapshot();
      await loadGitBranches();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [workspaceRoot, loadSnapshot, loadGitBranches]);

  const stashPush = useCallback(async (msg: string) => {
    if (!workspaceRoot || !isElectronDesktop()) return;
    setStashBusy(true);
    try {
      await gitStashPush(workspaceRoot, msg);
      await loadStash();
      await loadSnapshot();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setStashBusy(false);
    }
  }, [workspaceRoot, loadSnapshot, loadStash]);

  const stashApply = useCallback(async (ref: string) => {
    if (!workspaceRoot || !isElectronDesktop()) return;
    setStashBusy(true);
    try {
      await gitStashApply(workspaceRoot, ref);
      await loadStash();
      await loadSnapshot();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setStashBusy(false);
    }
  }, [workspaceRoot, loadSnapshot, loadStash]);

  const stashDrop = useCallback(async (ref: string) => {
    if (!workspaceRoot || !isElectronDesktop()) return;
    setStashBusy(true);
    try {
      await gitStashDrop(workspaceRoot, ref);
      await loadStash();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setStashBusy(false);
    }
  }, [workspaceRoot, loadStash]);

  const createNewBranch = useCallback(async () => {
    if (!workspaceRoot || !isElectronDesktop()) return;
    if (!newBranchName.trim()) return;
    setBranchBusy(true);
    try {
      await gitCreateBranch(workspaceRoot, newBranchName);
      setNewBranchName('');
      await loadGitBranches();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBranchBusy(false);
    }
  }, [workspaceRoot, newBranchName, loadGitBranches]);

  const stageAll = useCallback(async () => {
    if (!workspaceRoot || !isElectronDesktop()) return;
    await runGit(async () => {
      await gitStageAll(workspaceRoot);
    });
  }, [workspaceRoot, runGit]);

  const handleGitAction = useCallback(async (action: ScmGitAction) => {
    if (!workspaceRoot || !isElectronDesktop()) return;
    switch (action) {
      case 'fetch':
        await runGit(async () => { await gitFetchSnapshot(workspaceRoot); });
        break;
      case 'pull':
        await runGit(async () => { await gitPull(workspaceRoot); });
        break;
      case 'push':
        await runGit(async () => { await gitPush(workspaceRoot); });
        break;
      case 'createBranch':
        setBranchOpen(true);
        void loadGitBranches();
        break;
      case 'stageAll':
        await stageAll();
        break;
      case 'discardAll':
        if (window.confirm('Discard all local changes? This cannot be undone.')) {
          await runGit(async () => { await gitReset(workspaceRoot, 'hard'); });
        }
        break;
      case 'resetSoft':
        await runGit(async () => { await gitReset(workspaceRoot, 'soft'); });
        break;
      case 'resetMixed':
        await runGit(async () => { await gitReset(workspaceRoot, 'mixed'); });
        break;
      case 'resetHard':
        if (window.confirm('Reset hard? This will discard all uncommitted changes.')) {
          await runGit(async () => { await gitReset(workspaceRoot, 'hard'); });
        }
        break;
    }
  }, [workspaceRoot, runGit, stageAll, loadGitBranches]);

  const rootLabel = workspaceRoot ? workspaceRoot.replace(/\\/g, '/').split('/').filter(Boolean).pop() ?? '' : '';

  const renderChangeRow = (row: GitChangeRow, mode: 'staged' | 'unstaged') => {
    const code = gitStatusCode(row.index, row.worktree);
    const base = basename(row.path);
    const dir = dirname(row.path);
    return (
      <li key={`${mode}:${row.path}`} className="scm-change-item">
        <button
          type="button"
          className="scm-change-open"
          onClick={() => void blameFilePath(row.path)}
          title={row.path}
        >
          <FileTypeIcon path={row.path} className="scm-file-icon" size="sm" />
          <span className="scm-change-name">{base}</span>
          {dir && dir !== '.' && <span className="scm-change-dir">{dir}</span>}
        </button>
        <button
          type="button"
          className="scm-icon-btn"
          title="View diff"
          aria-label={`View diff ${row.path}`}
          onClick={() => void blameFilePath(row.path)}
        >
          <span className="codicon codicon-diff" aria-hidden />
        </button>
        <div className="scm-change-actions">
          {mode === 'unstaged' ? (
            <>
              <button
                type="button"
                className="scm-icon-btn"
                title="Stage"
                aria-label={`Stage ${row.path}`}
                disabled={busy}
                onClick={() => void stagePath(row.path)}
              >
                <span className="codicon codicon-add" aria-hidden />
              </button>
              <button
                type="button"
                className="scm-icon-btn"
                title="Discard changes"
                aria-label={`Discard changes ${row.path}`}
                disabled={busy || code === '?'}
                onClick={() => void restoreWorktree(row.path)}
              >
                <span className="codicon codicon-discard" aria-hidden />
              </button>
              <button
                type="button"
                className="scm-icon-btn"
                title="Blame"
                aria-label={`Blame ${row.path}`}
                disabled={busy || blameFile === row.path}
                onClick={() => void blameFilePath(row.path)}
              >
                <span className="codicon codicon-blame" aria-hidden />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="scm-icon-btn"
                title="Unstage"
                aria-label={`Unstage ${row.path}`}
                disabled={busy}
                onClick={() => void unstagePath(row.path)}
              >
                <span className="codicon codicon-remove" aria-hidden />
              </button>
              <button
                type="button"
                className="scm-icon-btn"
                title="Blame"
                aria-label={`Blame ${row.path}`}
                disabled={busy || blameFile === row.path}
                onClick={() => void blameFilePath(row.path)}
              >
                <span className="codicon codicon-blame" aria-hidden />
              </button>
            </>
          )}
        </div>
      </li>
    );
  };

  return (
    <>
      <div className="side-bar-title">
        <span>SOURCE CONTROL{rootLabel ? ` · ${rootLabel}` : ''}</span>
        <ScmGitToolbar
          disabled={busy || loading}
          hasRepo={Boolean(snapshot && workspaceRoot && isElectronDesktop())}
          onAction={handleGitAction}
        />
        <button
          type="button"
          className="scm-icon-btn scm-blame-toggle-btn"
          title="Blame"
          aria-label="Blame"
          disabled={busy}
          onClick={() => void blameFilePath('')}
        >
          <span className="codicon codicon-blame" aria-hidden />
        </button>
        <button
          type="button"
          className="scm-icon-btn"
          title="Stash"
          aria-label="Stash"
          disabled={busy}
          onClick={() => setStashOpen(true)}
        >
          <span className="codicon codicon-stash" aria-hidden />
        </button>
        <button
          type="button"
          className="scm-icon-btn"
          title="Branches"
          aria-label="Branches"
          disabled={busy}
          onClick={() => {
            setBranchOpen(true);
            void loadGitBranches();
          }}
        >
          <span className="codicon codicon-branch" aria-hidden />
        </button>
        <button
          type="button"
          className="scm-icon-btn"
          title="Log"
          aria-label="Git log"
          disabled={busy}
          onClick={() => {
            setLogOpen(true);
            void loadGitLog();
          }}
        >
          <span className="codicon codicon-history" aria-hidden />
        </button>
      </div>

      <div className="scm-panel">
        {!workspaceRoot &&
          (onOpenFolder ? (
            <SideBarOpenFolderHint onOpenFolder={onOpenFolder} />
          ) : (
            <p className="side-bar-placeholder-hint">Open folder…</p>
          ))}
        {!isElectronDesktop() && workspaceRoot && (
          <p className="side-bar-placeholder-hint">Git requires the Objectiv desktop app.</p>
        )}
        {error && (
          <div className="scm-error" role="alert">
            <span className="codicon codicon-error" aria-hidden />
            <p>{error}</p>
          </div>
        )}
        {!snapshot &&
          (loading ? (
            <p className="side-bar-placeholder-hint scm-loading">Loading repository…</p>
          ) : (
            <p className="side-bar-placeholder-hint">No git repository found.</p>
          ))}
        {snapshot && (
          <>
            <button
              type="button"
              className="scm-section-header"
              aria-expanded={stagedOpen}
              onClick={() => setStagedOpen((v) => !v)}
            >
              <span
                className={`codicon ${stagedOpen ? 'codicon-chevron-down' : 'codicon-chevron-right'}`}
                aria-hidden
              />
              <span className="scm-section-title">Staged Changes</span>
              <span className="scm-section-count">{staged.length}</span>
            </button>
            {stagedOpen && (
              <ul className="scm-change-list">
                {staged.length === 0 ? (
                  <li className="scm-empty-row">No staged changes</li>
                ) : (
                  staged.map((row) => renderChangeRow(row, 'staged'))
                )}
              </ul>
            )}

            <button
              type="button"
              className="scm-section-header"
              aria-expanded={changesOpen}
              onClick={() => setChangesOpen((v) => !v)}
            >
              <span
                className={`codicon ${changesOpen ? 'codicon-chevron-down' : 'codicon-chevron-right'}`}
                aria-hidden
              />
              <span className="scm-section-title">Changes</span>
              <span className="scm-section-count">{unstaged.length}</span>
            </button>
            {changesOpen && (
              <ul className="scm-change-list">
                {unstaged.length === 0 ? (
                  <li className="scm-empty-row">No changes</li>
                ) : (
                  unstaged.map((row) => renderChangeRow(row, 'unstaged'))
                )}
              </ul>
            )}

            {/* Stash Panel */}
            {stashOpen && (
              <section className="scm-section">
                <div className="scm-section-header">
                  <span className="codicon codicon-stash" aria-hidden />
                  <span className="scm-section-title">Stashes</span>
                  <span className="scm-section-count">{stashList.length}</span>
                </div>
                {stashBusy ? (
                  <p className="side-bar-placeholder-hint">Loading stashes…</p>
                ) : stashList.length === 0 ? (
                  <p className="side-bar-placeholder-hint">No stashes</p>
                ) : (
                  <ul className="scm-stash-list">
                    {stashList.map((s) => (
                      <li key={s} className="scm-stash-item">
                        <span className="scm-stash-label">{s}</span>
                        <div className="scm-stash-actions">
                          <button
                            type="button"
                            className="scm-icon-btn"
                            title="Apply"
                            aria-label={`Apply stash ${s}`}
                            disabled={stashBusy}
                            onClick={() => void stashApply(s.split(':')[0].trim())}
                          >
                            <span className="codicon codicon-apply" aria-hidden />
                          </button>
                          <button
                            type="button"
                            className="scm-icon-btn"
                            title="Drop"
                            aria-label={`Drop stash ${s}`}
                            disabled={stashBusy}
                            onClick={() => void stashDrop(s.split(':')[0].trim())}
                          >
                            <span className="codicon codicon-trash" aria-hidden />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="scm-stash-controls">
                  <input
                    className="scm-stash-input"
                    placeholder="Stash message…"
                    value={stashMsg}
                    onChange={(e) => setStashMsg(e.target.value)}
                  />
                  <button
                    type="button"
                    className="scm-icon-btn scm-stash-push-btn"
                    title="Stash changes"
                    disabled={stashBusy}
                    onClick={() => void stashPush(stashMsg)}
                  >
                    <span className="codicon codicon-add" aria-hidden />
                  </button>
                </div>
              </section>
            )}

            {/* Branch Panel */}
            {branchOpen && (
              <section className="scm-section">
                <div className="scm-section-header">
                  <span className="codicon codicon-branch" aria-hidden />
                  <span className="scm-section-title">Branches</span>
                  <span className="scm-section-count">{branchList.length}</span>
                </div>
                {branchBusy ? (
                  <p className="side-bar-placeholder-hint">Loading branches…</p>
                ) : branchList.length === 0 ? (
                  <p className="side-bar-placeholder-hint">No branches</p>
                ) : (
                  <ul className="scm-stash-list">
                    {branchList.map((b) => (
                      <li key={b} className="scm-stash-item">
                        <span className="scm-stash-label">{b}</span>
                        <button
                          type="button"
                          className="scm-icon-btn scm-branch-checkout-btn"
                          title="Checkout branch"
                          disabled={branchBusy}
                          onClick={() => void switchBranch(b)}
                        >
                          <span className="codicon codicon-check" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="scm-stash-controls">
                  <input
                    className="scm-stash-input"
                    placeholder="New branch name…"
                    value={newBranchName}
                    onChange={(e) => setNewBranchName(e.target.value)}
                  />
                  <button
                    type="button"
                    className="scm-icon-btn scm-stash-push-btn"
                    title="Create branch"
                    disabled={branchBusy}
                    onClick={() => void createNewBranch()}
                  >
                    <span className="codicon codicon-add" aria-hidden />
                  </button>
                </div>
              </section>
            )}

            {/* Log Panel */}
            {logOpen && (
              <section className="scm-section">
                <div className="scm-section-header">
                  <span className="codicon codicon-history" aria-hidden />
                  <span className="scm-section-title">Commits</span>
                  <span className="scm-section-count">{commits.length}</span>
                </div>
                {busy ? (
                  <p className="side-bar-placeholder-hint">Loading commits…</p>
                ) : commits.length === 0 ? (
                  <p className="side-bar-placeholder-hint">No commits</p>
                ) : (
                  <ul className="scm-stash-list">
                    {commits.map((c) => (
                      <li key={c} className="scm-stash-item">
                        <span className="scm-stash-label">{c}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </>
  );
}
