<script lang="ts">
  import { Trash2 } from "@lucide/svelte";

  import type { Passkey } from "$lib/api";
  import { formatDate } from "$lib/format";

  let {
    passkeys,
    busy,
    onRemove,
    onRename,
  }: {
    passkeys: Passkey[];
    busy: boolean;
    onRemove: (passkey: Passkey) => void;
    onRename: (passkey: Passkey, name: string) => Promise<void>;
  } = $props();

  // Each row owns its own rename input, so opening one never clears another.
  let editing = $state<string | null>(null);
  let editName = $state("");

  async function saveName(passkey: Passkey) {
    const name = editName.trim();
    if (!name || name === passkey.name) {
      editing = null;
      return;
    }
    await onRename(passkey, name);
    editing = null;
  }
</script>

<ul>
  {#each passkeys as passkey (passkey.id)}
    <li>
      {#if editing === passkey.id}
        <form
          class="rename"
          onsubmit={(event) => {
            event.preventDefault();
            void saveName(passkey);
          }}
        >
          <input
            aria-label="Passkey name"
            maxlength="64"
            bind:value={editName}
          />
          <button type="submit" disabled={busy}>Save</button>
          <button type="button" onclick={() => (editing = null)}>Cancel</button>
        </form>
      {:else}
        <div>
          <strong>{passkey.name}</strong>
          <small>
            Added {formatDate(passkey.created_at)} · {passkey.last_used_at
              ? `last used ${formatDate(passkey.last_used_at)}`
              : "never used"}
          </small>
        </div>
        <div class="row-actions">
          <button
            type="button"
            onclick={() => {
              editing = passkey.id;
              editName = passkey.name;
            }}
          >
            Rename
          </button>
          <button
            type="button"
            class="danger"
            aria-label={`Remove ${passkey.name}`}
            disabled={busy}
            onclick={() => onRemove(passkey)}
          >
            <Trash2 size={15} />
          </button>
        </div>
      {/if}
    </li>
  {/each}
</ul>

<style>
  ul {
    display: grid;
    gap: 0;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.65rem 0;
    border-top: 1px solid var(--border);
  }

  li > div:first-child {
    display: grid;
    gap: 0.15rem;
    min-width: 0;
  }

  small {
    color: var(--text-muted);
    font-size: 0.78rem;
  }

  .row-actions {
    display: flex;
    gap: 0.4rem;
  }

  form.rename {
    display: flex;
    width: 100%;
    gap: 0.4rem;
  }

  form.rename input {
    flex: 1;
  }

  input {
    min-height: 2.5rem;
    padding: 0 0.7rem;
    border: 1px solid var(--border);
    border-radius: calc(var(--radius) - 4px);
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 1rem;
  }

  button {
    display: inline-flex;
    min-height: 2.4rem;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    padding: 0 0.75rem;
    border: 1px solid var(--border);
    border-radius: calc(var(--radius) - 4px);
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 0.85rem;
    cursor: pointer;
  }

  button.danger {
    color: var(--danger);
  }

  button:disabled {
    cursor: default;
    opacity: 0.55;
  }

  button:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
</style>
