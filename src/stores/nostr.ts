import { defineStore } from "pinia";
import { markRaw, watch, type WatchStopHandle } from "vue";
import NDK, {
  NDKFilter,
  NDKPrivateKeySigner,
  ProfilePointer,
} from "@nostr-dev-kit/ndk";
import {
  finalizeEvent,
  generateSecretKey,
  getPublicKey,
  nip04,
  nip17,
  nip19,
  type Event,
} from "nostr-tools";
import {
  publishRelayEvent,
  subscribeToBackdatedRelayEvents,
  subscribeToRelayEvents,
} from "src/js/nostr-relays";
import {
  connectNip46Signer,
  createLocalNostrSigner,
  getNip07Signer,
  type NostrSignerSession,
} from "src/js/nostr-signers";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js"; // already an installed dependency
import { useWalletStore } from "./wallet";
import { useLocalStorage } from "@vueuse/core";
import { useSettingsStore } from "./settings";
import { useReceiveTokensStore } from "./receiveTokensStore";
import {
  getEncodedToken,
  normalizeProofAmounts,
  PaymentRequest,
  Token,
} from "@cashu/cashu-ts";
import { useTokensStore } from "./tokens";
import {
  notifyApiError,
  notifyError,
  notifySuccess,
  notifyWarning,
} from "../js/notify";
import { i18n } from "src/boot/i18n";
import { useSendTokensStore } from "./sendTokensStore";
import { usePRStore } from "./payment-request";
import token from "../js/token";

const GIFT_WRAP_WINDOW_SECONDS = 2 * 24 * 60 * 60;
const SEEN_EVENT_RETENTION_SECONDS = 10 * 24 * 60 * 60;

type NostrEventLog = {
  id: string;
  created_at: number;
};

type ReadySigner = {
  signer: NostrSignerSession;
  pubkey: string;
  save?: () => void;
};

export enum SignerType {
  NIP07 = "NIP07",
  NIP46 = "NIP46",
  PRIVATEKEY = "PRIVATEKEY",
  SEED = "SEED",
}

export const useNostrStore = defineStore("nostr", {
  state: () => ({
    connected: false,
    pubkey: useLocalStorage<string>("cashu.ndk.pubkey", ""),
    relays: useLocalStorage<string[]>(
      "cashu.nostr.relays",
      useSettingsStore().defaultNostrRelays
    ),
    ndk: {} as NDK,
    signerType: useLocalStorage<SignerType>(
      "cashu.ndk.signerType",
      SignerType.SEED
    ),
    nip46Token: useLocalStorage<string>("cashu.ndk.nip46Token", ""),
    nip46ClientKey: useLocalStorage<string>("cashu.ndk.nip46ClientKey", ""),
    privateKeySignerPrivateKey: useLocalStorage<string>(
      "cashu.ndk.privateKeySignerPrivateKey",
      ""
    ),
    seedSignerPrivateKey: useLocalStorage<string>(
      "cashu.ndk.seedSignerPrivateKey",
      ""
    ),
    seedSignerPublicKey: useLocalStorage<string>(
      "cashu.ndk.seedSignerPublicKey",
      ""
    ),
    signer: null as NostrSignerSession | null,
    signerRequest: null as AbortController | null,
    signerInitialization: null as Promise<boolean> | null,
    initialized: false,
    lastEventTimestamp: useLocalStorage<number>(
      "cashu.ndk.lastEventTimestamp",
      0
    ),
    nip17EventIdsWeHaveSeen: useLocalStorage<NostrEventLog[]>(
      "cashu.ndk.nip17EventIdsWeHaveSeen",
      []
    ),
    stopWatchingPaymentRequests: null as WatchStopHandle | null,
  }),
  getters: {
    seedSigner: (state) => new NDKPrivateKeySigner(state.seedSignerPrivateKey),
    seedSignerPrivateKeyNsec: (state) => {
      const sk = hexToBytes(state.seedSignerPrivateKey);
      return nip19.nsecEncode(sk);
    },
    nprofile: (state) => {
      const profile: ProfilePointer = {
        pubkey: state.pubkey,
        relays: state.relays,
      };
      return nip19.nprofileEncode(profile);
    },
    seedSignerNprofile: (state) => {
      const profile: ProfilePointer = {
        pubkey: state.seedSignerPublicKey,
        relays: state.relays,
      };
      return nip19.nprofileEncode(profile);
    },
  },
  actions: {
    initNdkReadOnly: function () {
      this.ndk = new NDK({ explicitRelayUrls: this.relays });
      this.ndk.connect();
      this.connected = true;
    },
    initSignerIfNotSet: async function () {
      if (!this.initialized) await this.initSigner();
    },
    initSigner: async function (): Promise<boolean> {
      if (this.signerInitialization) return this.signerInitialization;
      switch (this.signerType) {
        case SignerType.NIP07:
          return this.initNip07Signer();
        case SignerType.NIP46:
          return this.initNip46Signer();
        case SignerType.PRIVATEKEY:
          return this.initPrivateKeySigner();
        default:
          return this.initWalletSeedPrivateKeySigner();
      }
    },
    selectSigner: function (
      type: SignerType,
      connect: (signal: AbortSignal) => Promise<ReadySigner>
    ): Promise<boolean> {
      this.signerRequest?.abort();
      const request = markRaw(new AbortController());
      this.signerRequest = request;
      const pending = connect(request.signal)
        .then(async (ready) => {
          if (request.signal.aborted) {
            await ready.signer.close?.();
            return false;
          }
          const previous = this.signer;
          ready.save?.();
          this.signer = markRaw(ready.signer);
          this.signerType = type;
          this.pubkey = ready.pubkey;
          this.initialized = true;
          await previous?.close?.();
          return true;
        })
        .catch((error) => {
          if (!request.signal.aborted) throw error;
          return false;
        })
        .finally(() => {
          if (this.signerRequest === request) {
            this.signerRequest = null;
            this.signerInitialization = null;
          }
        });
      this.signerInitialization = pending;
      return pending;
    },
    signDummyEvent: async function (): Promise<Event> {
      await this.initSignerIfNotSet();
      if (!this.signer) throw new Error("No Nostr signer connected");
      return this.signer.signEvent({
        kind: 1,
        content: "Hello, world!",
        tags: [],
        created_at: Math.floor(Date.now() / 1000),
      });
    },
    setPubkey: function (pubkey: string) {
      this.pubkey = pubkey;
    },
    checkNip07Signer: async function (): Promise<boolean> {
      try {
        const signer = await getNip07Signer();
        return !!(await signer.getPublicKey());
      } catch {
        return false;
      }
    },
    initNip07Signer: async function (): Promise<boolean> {
      return this.selectSigner(SignerType.NIP07, async () => {
        const signer = await getNip07Signer();
        const pubkey = await signer.getPublicKey();
        if (!pubkey) throw new Error("NIP-07 access was denied");
        return { signer, pubkey };
      });
    },
    initNip46Signer: async function (nip46Token?: string): Promise<boolean> {
      const token = (
        nip46Token ||
        this.nip46Token ||
        prompt("Enter your NIP-46 connection string")
      )?.trim();
      if (!token) return false;

      const clientKey = token === this.nip46Token ? this.nip46ClientKey : "";
      const key = clientKey ? hexToBytes(clientKey) : generateSecretKey();
      return this.selectSigner(SignerType.NIP46, async (signal) => {
        const ready = await connectNip46Signer(
          token,
          this.relays,
          key,
          !!clientKey,
          signal,
          (url) => {
            if (/^https?:\/\//i.test(url)) {
              window.open(url, "auth", "width=600,height=600,noopener");
            }
          }
        );
        return {
          ...ready,
          save: () => {
            this.nip46Token = token;
            this.nip46ClientKey = bytesToHex(key);
          },
        };
      });
    },
    resetNip46Signer: async function () {
      this.nip46Token = "";
      this.nip46ClientKey = "";
      return this.initWalletSeedPrivateKeySigner();
    },
    initPrivateKeySigner: async function (nsec?: string): Promise<boolean> {
      const savedKey = this.privateKeySignerPrivateKey;
      if (!nsec && !savedKey) nsec = prompt("Enter your nsec") ?? undefined;
      if (!nsec && !savedKey) return false;

      let key: Uint8Array;
      if (nsec) {
        const decoded = nip19.decode(nsec.trim());
        if (decoded.type !== "nsec")
          throw new Error("Enter a Nostr private key (nsec)");
        key = decoded.data;
      } else {
        key = hexToBytes(savedKey);
      }
      return this.selectSigner(SignerType.PRIVATEKEY, async () => {
        const signer = createLocalNostrSigner(key);
        return {
          signer,
          pubkey: await signer.getPublicKey(),
          save: () => {
            this.privateKeySignerPrivateKey = bytesToHex(key);
          },
        };
      });
    },
    resetPrivateKeySigner: async function () {
      this.privateKeySignerPrivateKey = "";
      return this.initWalletSeedPrivateKeySigner();
    },
    walletSeedGenerateKeyPair: function () {
      const key = useWalletStore().seed.slice(0, 32);
      this.seedSignerPrivateKey = bytesToHex(key);
      this.seedSignerPublicKey = getPublicKey(key);
      return key;
    },
    initWalletSeedPrivateKeySigner: async function (): Promise<boolean> {
      if (!useWalletStore().mnemonic) return false;
      return this.selectSigner(SignerType.SEED, async () => {
        const key = this.walletSeedGenerateKeyPair();
        const signer = createLocalNostrSigner(key);
        return { signer, pubkey: await signer.getPublicKey() };
      });
    },
    fetchEventsFromUser: async function () {
      if (!this.connected) this.initNdkReadOnly();
      const filter: NDKFilter = { kinds: [1], authors: [this.pubkey] };
      return await this.ndk.fetchEvents(filter);
    },

    sendNip04DirectMessage: async function (
      recipient: string,
      message: string
    ) {
      const key = generateSecretKey();
      const event = finalizeEvent(
        {
          kind: 4,
          created_at: Math.floor(Date.now() / 1000),
          tags: [["p", recipient]],
          content: await nip04.encrypt(key, recipient, message),
        },
        key
      );
      try {
        await publishRelayEvent(this.relays, event);
        notifySuccess("NIP-04 event published");
      } catch {
        notifyError("Could not publish NIP-04 event");
      }
    },
    subscribeToNip04DirectMessages: function () {
      const key = this.walletSeedGenerateKeyPair();
      this.lastEventTimestamp ||= Math.floor(Date.now() / 1000);
      return subscribeToRelayEvents(
        this.relays,
        {
          kinds: [4],
          "#p": [this.seedSignerPublicKey],
          since: this.lastEventTimestamp,
        },
        async (event) => {
          try {
            const content = nip04.decrypt(key, event.pubkey, event.content);
            this.lastEventTimestamp = Math.floor(Date.now() / 1000);
            await this.parseMessageForEcash(content);
          } catch {
            console.error("Could not process NIP-04 message");
          }
        }
      );
    },
    sendNip17DirectMessageToNprofile: async function (
      nprofile: string,
      message: string
    ) {
      const decoded = nip19.decode(nprofile);
      if (decoded.type !== "nprofile")
        throw new Error("Invalid Nostr recipient profile");
      await this.sendNip17DirectMessage(
        decoded.data.pubkey,
        message,
        decoded.data.relays
      );
    },
    sendNip17DirectMessage: async function (
      recipient: string,
      message: string,
      relays?: string[]
    ) {
      const key = this.walletSeedGenerateKeyPair();
      const event = nip17.wrapEvent(
        key,
        { publicKey: recipient },
        message,
        undefined,
        undefined,
        Math.floor(Date.now() / 1000)
      );
      try {
        await publishRelayEvent(relays?.length ? relays : this.relays, event);
      } catch (error) {
        throw new Error("Could not publish NIP-17 event", { cause: error });
      }
    },
    subscribeToNip17DirectMessages: function () {
      const key = this.walletSeedGenerateKeyPair();
      const pubkey = this.seedSignerPublicKey;
      this.lastEventTimestamp ||= Math.floor(Date.now() / 1000);
      return subscribeToBackdatedRelayEvents(
        this.relays,
        () => ({
          kinds: [1059],
          "#p": [pubkey],
          since: this.lastEventTimestamp - GIFT_WRAP_WINDOW_SECONDS,
        }),
        async (event) => {
          if (this.nip17EventIdsWeHaveSeen.some(({ id }) => id === event.id))
            return;
          try {
            const rumor = nip17.unwrapEvent(event, key);
            if (rumor.kind !== 14) return;
            const now = Math.floor(Date.now() / 1000);
            this.nip17EventIdsWeHaveSeen = this.nip17EventIdsWeHaveSeen.filter(
              ({ created_at }) =>
                created_at > now - SEEN_EVENT_RETENTION_SECONDS
            );
            this.nip17EventIdsWeHaveSeen.push({
              id: event.id,
              created_at: event.created_at,
            });
            this.lastEventTimestamp = now;
            await this.parseMessageForEcash(rumor.content);
          } catch {
            console.error("Could not process NIP-17 message");
          }
        }
      );
    },
    startPaymentRequestListener: function () {
      if (this.stopWatchingPaymentRequests) return;
      const requests = usePRStore();
      const wallet = useWalletStore();
      this.stopWatchingPaymentRequests = watch(
        () =>
          [
            requests.enablePaymentRequest,
            wallet.mnemonic,
            ...this.relays,
          ] as const,
        ([enabled, mnemonic], _, onCleanup) => {
          if (!enabled || !mnemonic) return;
          const subscription = this.subscribeToNip17DirectMessages();
          onCleanup(() => void subscription.close());
        },
        { immediate: true }
      );
    },
    stopPaymentRequestListener: function () {
      this.stopWatchingPaymentRequests?.();
      this.stopWatchingPaymentRequests = null;
    },
    parseMessageForEcash: async function (message: string) {
      let payload: ReturnType<typeof PaymentRequest.decodePayload> | undefined;
      try {
        payload = PaymentRequest.decodePayload(message);
      } catch {
        // Plain ecash messages do not use the NUT-18 payload format.
      }
      if (payload) {
        try {
          const receiveStore = useReceiveTokensStore();
          const prStore = usePRStore();
          const sendTokensStore = useSendTokensStore();
          const tokensStore = useTokensStore();
          const proofs = payload.proofs;
          const mint = payload.mint;
          const unit = payload.unit;
          const token = {
            proofs: normalizeProofAmounts(proofs),
            mint: mint,
            unit: unit,
          } as Token;

          const tokenStr = getEncodedToken(token);

          const tokenInHistory = tokensStore.tokenAlreadyInHistory(tokenStr);
          if (tokenInHistory && tokenInHistory.amount > 0) {
            console.log("### incoming token already in history");
            return;
          }
          const knowThisMint = receiveStore.knowThisMintOfTokenJson(token);
          // Only payments to a request stored here can be checked (eg not one made on another device).
          const ours = prStore.ourPaymentRequests.some(
            (r) => r.id === payload.id
          );
          const satisfied =
            knowThisMint &&
            (!ours || (await prStore.paymentSatisfiesRequest(payload)));
          if (ours && knowThisMint && !satisfied) {
            notifyWarning("Payment does not match the request");
          }
          const registerOnRequest = !ours || satisfied;
          const historyId = await this.addPendingTokenToHistory(
            tokenStr,
            false,
            registerOnRequest ? payload.id : undefined
          );
          try {
            if (historyId && registerOnRequest) {
              prStore.registerIncomingPaymentForRequest(
                payload.id ?? "",
                historyId
              );
            }
          } catch (e) {
            console.error("Failed to register incoming payment to PR:", e);
          }
          receiveStore.receiveData.tokensBase64 = tokenStr;
          sendTokensStore.showSendTokens = false;
          if (prStore.receivePaymentRequestsAutomatically && satisfied) {
            const success = await receiveStore.receiveIfDecodes();
            if (success) {
              prStore.showPRDialog = false;
            } else {
              notifyWarning("Could not receive incoming payment");
            }
          } else {
            prStore.showPRDialog = false;
            receiveStore.showReceiveTokens = true;
          }
        } catch {
          // Leave failed payment handling to the receive flow.
        }
        return;
      }

      const receiveStore = useReceiveTokensStore();
      const words = message.split(/\s+/);
      const tokens = words.filter((word) => {
        return word.startsWith("cashuA") || word.startsWith("cashuB");
      });
      const tokensStore = useTokensStore();
      let unsavedToken: string | undefined;
      for (const tokenStr of tokens) {
        receiveStore.receiveData.tokensBase64 = tokenStr;
        receiveStore.showReceiveTokens = true;
        await this.addPendingTokenToHistory(tokenStr);
        // A token whose save failed is not in history (it was rolled back).
        if (!unsavedToken && !tokensStore.tokenAlreadyInHistory(tokenStr)) {
          unsavedToken = tokenStr;
        }
      }
      // A later token in the message may have replaced the view of one that
      // could not be saved; show that one again so it stays reachable.
      if (unsavedToken) {
        receiveStore.receiveData.tokensBase64 = unsavedToken;
        receiveStore.showReceiveTokens = true;
      }
    },
    addPendingTokenToHistory: async function (
      tokenStr: string,
      verbose = true,
      paymentRequestId?: string
    ): Promise<string | undefined> {
      const receiveStore = useReceiveTokensStore();
      const tokensStore = useTokensStore();
      if (tokensStore.tokenAlreadyInHistory(tokenStr)) {
        notifySuccess("Ecash already in history");
        receiveStore.showReceiveTokens = false;
        return undefined;
      }
      const decodedToken = token.decodeMeta(tokenStr);
      if (decodedToken == undefined) {
        throw Error("could not decode token");
      }
      let id: string;
      try {
        id = await tokensStore.addPendingToken({
          amount: decodedToken.amount,
          token: tokenStr,
          mint: token.getMint(decodedToken),
          unit: token.getUnit(decodedToken),
          paymentRequestId,
        });
      } catch (error: any) {
        // Keep the incoming token reachable (receive dialog / auto-receive)
        // even though it could not be saved to history.
        notifyApiError(
          error,
          i18n.global.t("wallet.notifications.history_save_failed")
        );
        return undefined;
      }
      // Overlapping messages share the receive dialog: close it only if it
      // still shows this token, not one a later message opened meanwhile.
      if (receiveStore.receiveData.tokensBase64 === tokenStr) {
        receiveStore.showReceiveTokens = false;
      }
      // show success notification
      if (verbose) {
        notifySuccess("Ecash added to history.");
      }
      return id;
    },
  },
});
