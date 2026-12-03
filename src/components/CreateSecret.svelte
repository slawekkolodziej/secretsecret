<script lang="ts">
  import { encryptData, encryptDataWithRandomKey } from '../lib/browserCrypto';
  import type { CreateSecretPayload } from '../lib/schema';
  import CreateSecretForm from './CreateSecretForm.svelte';
  import PresentShareLink from './PresentShareLink.svelte';

  let shareData: { link: string; password?: string; oneClick: boolean } | null =
    null;

  async function handleSubmit(data: CreateSecretPayload) {
    let secret: string;
    let oneClickKey: string | null = null;

    if (data.oneClick) {
      const encryptedResult = await encryptDataWithRandomKey(data.secret);
      secret = encryptedResult.encrypted;
      oneClickKey = encryptedResult.key;
    } else {
      secret = await encryptData(data.secret, data.passphrase);
    }

    const result = await fetch('/api/secrets', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        expire: data.expire,
        destruct: data.destruct,
        secret
      })
    });

    if (result.ok) {
      const { id } = await result.json();
      const baseUrl = getShareUrl(id);

      if (data.oneClick && oneClickKey) {
        // One-click: embed random 256-bit key in URL hash
        shareData = {
          link: baseUrl + '#' + encodeURIComponent(oneClickKey),
          oneClick: true
        };
      } else {
        // Manual: separate link and password
        shareData = {
          link: baseUrl,
          password: data.passphrase,
          oneClick: false
        };
      }
    }
  }

  function handleCreateAnother() {
    shareData = null;
  }

  function getShareUrl(id: string) {
    const baseUrl = location.origin;
    return `${baseUrl}/share/${id}`;
  }
</script>

{#if shareData}
  <PresentShareLink onCreateAnother={handleCreateAnother} {shareData} />
{:else}
  <CreateSecretForm onSubmit={handleSubmit} />
{/if}
