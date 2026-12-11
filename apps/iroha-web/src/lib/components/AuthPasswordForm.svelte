<script lang="ts">
  import { Eye, EyeOff } from "@lucide/svelte";

  let {
    isSetup,
    busy,
    onSubmit,
    username = $bindable(""),
    password = $bindable(""),
    confirmPassword = $bindable(""),
  }: {
    isSetup: boolean;
    busy: boolean;
    onSubmit: (event: SubmitEvent) => void;
    username?: string;
    password?: string;
    confirmPassword?: string;
  } = $props();

  let showPassword = $state(false);
</script>

<form class="password-form" onsubmit={onSubmit}>
  <label>
    <span>Username</span>
    <input
      name="username"
      type="text"
      autocomplete="username"
      autocapitalize="none"
      spellcheck="false"
      placeholder="Username"
      required
      bind:value={username}
    />
  </label>
  {#if isSetup}
    <small class="muted">
      Lowercase letters, digits, dots, dashes, or underscores.
    </small>
  {/if}

  <label>
    <span>Password</span>
    <span class="password-input-wrap">
      <input
        name="password"
        type={showPassword ? "text" : "password"}
        autocomplete={isSetup ? "new-password" : "current-password"}
        placeholder="Password"
        minlength={isSetup ? 12 : undefined}
        required
        bind:value={password}
      />
      <button
        type="button"
        class="reveal-btn"
        aria-label={showPassword ? "Hide password" : "Show password"}
        onclick={() => (showPassword = !showPassword)}
      >
        {#if showPassword}<EyeOff size={16} />{:else}<Eye size={16} />{/if}
      </button>
    </span>
  </label>

  {#if isSetup}
    <label>
      <span>Confirm password</span>
      <input
        name="confirm-password"
        type={showPassword ? "text" : "password"}
        autocomplete="new-password"
        minlength="12"
        required
        bind:value={confirmPassword}
      />
    </label>
    <small class="muted">
      At least 12 characters. You can register passkeys once signed in.
    </small>
  {/if}

  <button type="submit" class="submit-btn" disabled={busy}>
    {busy
      ? isSetup
        ? "Creating account…"
        : "Signing in…"
      : isSetup
        ? "Create account"
        : "Sign in"}
  </button>
</form>

<style>
  .password-form {
    display: grid;
    gap: 0.85rem;
  }

  .muted {
    margin: 0;
    font-size: 0.85rem;
    color: var(--text-muted);
  }

  label {
    display: grid;
    gap: 0.35rem;
    font-size: 0.84rem;
    font-weight: 600;
  }

  input {
    width: 100%;
    min-height: 2.5rem;
    padding: 0 0.75rem;
    border: 1px solid var(--border);
    border-radius: calc(var(--radius) - 4px);
    background: var(--surface-2);
    color: var(--text);
    font: inherit;
    font-size: 0.92rem;
  }

  .password-input-wrap {
    position: relative;
    display: flex;
    align-items: center;
  }

  .password-input-wrap input {
    padding-right: 2.5rem;
  }

  .reveal-btn {
    position: absolute;
    right: 0.4rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2rem;
    height: 2rem;
    border: 0;
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
  }

  .reveal-btn:hover {
    color: var(--text);
  }

  .submit-btn {
    min-height: 2.5rem;
    margin-top: 0.25rem;
    border: 1px solid var(--border);
    border-radius: calc(var(--radius) - 4px);
    background: var(--surface-2);
    color: var(--text);
    font-size: 0.92rem;
    font-weight: 650;
    cursor: pointer;
  }

  .submit-btn:hover:not(:disabled) {
    border-color: var(--accent);
    color: var(--accent);
  }

  .submit-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
</style>
