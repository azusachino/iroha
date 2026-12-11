<script lang="ts">
  import { Play } from "@lucide/svelte";

  import PanelFrame from "@iroha/shared/components/PanelFrame.svelte";

  let {
    jobsReady,
    jobsError,
    actionPending,
    actionError,
    actionActive,
    onRun,
  }: {
    jobsReady: boolean;
    jobsError: string | null;
    actionPending: boolean;
    actionError: string | null;
    actionActive: (action: string) => boolean;
    onRun: (
      action:
        "media-sync-anilist" | "media-sync-bangumi" | "media-bridge-refresh",
    ) => void;
  } = $props();
</script>

<PanelFrame title="Start background work">
  {#snippet meta()}
    <Play size={17} class="panel-icon" />
  {/snippet}
  <p class="panel-copy">
    These use the durable worker queue and can be safely followed below.
  </p>
  {#if actionError}<p class="error" role="alert">
      Could not start action: {actionError}
    </p>{/if}
  {#if !jobsReady || jobsError}<p class="panel-copy">
      Recover the job status read before starting an action.
    </p>{/if}
  <div class="action-list">
    <button
      type="button"
      disabled={actionPending ||
        !jobsReady ||
        !!jobsError ||
        actionActive("media-sync-anilist")}
      onclick={() => onRun("media-sync-anilist")}
    >
      <span>
        <strong>AniList</strong><small>
          {actionActive("media-sync-anilist")
            ? "Sync already running"
            : "Refresh anime and manga"}
        </small>
      </span><Play size={15} />
    </button>
    <button
      type="button"
      disabled={actionPending ||
        !jobsReady ||
        !!jobsError ||
        actionActive("media-sync-bangumi")}
      onclick={() => onRun("media-sync-bangumi")}
    >
      <span>
        <strong>Bangumi</strong><small>
          {actionActive("media-sync-bangumi")
            ? "Sync already running"
            : "Refresh the Chinese catalog"}
        </small>
      </span><Play size={15} />
    </button>
    <button
      type="button"
      disabled={actionPending ||
        !jobsReady ||
        !!jobsError ||
        actionActive("media-bridge-refresh")}
      onclick={() => onRun("media-bridge-refresh")}
    >
      <span>
        <strong>Media bridge</strong><small>
          {actionActive("media-bridge-refresh")
            ? "Refresh already running"
            : "Re-fetch the Bangumi/AniList crosswalk"}
        </small>
      </span><Play size={15} />
    </button>
  </div>
</PanelFrame>

<style>
  .panel-copy {
    margin: 0;
    color: var(--text-muted);
    font-size: 0.85rem;
    line-height: 1.5;
  }
  .action-list {
    display: grid;
    gap: 0.5rem;
  }
  .action-list button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    min-height: 3.8rem;
    padding: 0 0.9rem;
    border: 1px solid var(--border);
    border-radius: calc(var(--radius) - 2px);
    background: transparent;
    color: var(--text);
    text-align: left;
    cursor: pointer;
  }
  .action-list span {
    display: grid;
    gap: 0.2rem;
  }
  .action-list small {
    color: var(--text-muted);
  }
  /* The icon is rendered inside PanelFrame's slot, so match it globally. */
  :global(.panel-icon) {
    color: var(--accent);
  }
  button:hover {
    border-color: var(--accent);
    color: var(--accent);
  }
  :is(button):focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
  button:disabled {
    cursor: default;
    opacity: 0.5;
  }
  .error {
    margin: 0;
    color: var(--danger);
  }
</style>
