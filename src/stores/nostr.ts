import { defineStore } from "pinia";
import { markRaw } from "vue";
import NDK, {
  NDKEvent,
  NDKFilter,
  NDKPrivateKeySigner,
  NostrEvent,
  NDKKind,
  NDKRelaySet,
  NDKRelay,
  NDKTag,
  ProfilePointer,
} from "@nostr-dev-kit/ndk";
import { nip04, nip19, nip44, type Event } from "nostr-tools";
import {
  connectNip46Signer,
  createLocalNostrSigner,
  getNip07Signer,
  type NostrSignerSession,
} from "src/js/nostr-signers";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js"; // already an installed dependency
import { useWalletStore } from "./wallet";
import { generateSecretKey, getPublicKey } from "nostr-tools";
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
  notify,
} from "../js/notify";
import { i18n } from "src/boot/i18n";
import { useSendTokensStore } from "./sendTokensStore";
import { usePRStore } from "./payment-request";
import token from "../js/token";
import { HistoryToken } from "./tokens";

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
    seedSigner: {} as NDKPrivateKeySigner,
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
  }),
  getters: {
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
    walletSeedGenerateKeyPair: async function () {
      const key = useWalletStore().seed.slice(0, 32);
      this.seedSignerPrivateKey = bytesToHex(key);
      this.seedSignerPublicKey = getPublicKey(key);
      this.seedSigner = new NDKPrivateKeySigner(this.seedSignerPrivateKey);
      return key;
    },
    initWalletSeedPrivateKeySigner: async function (): Promise<boolean> {
      if (!useWalletStore().mnemonic) return false;
      return this.selectSigner(SignerType.SEED, async () => {
        const key = await this.walletSeedGenerateKeyPair();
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
      const randomPrivateKey = generateSecretKey();
      const randomPublicKey = getPublicKey(randomPrivateKey);
      // const randomPrivateKey = hexToBytes(this.seedSignerPrivateKey);
      // const randomPublicKey = this.pubkey;
      const ndk = new NDK({
        explicitRelayUrls: this.relays,
        signer: new NDKPrivateKeySigner(bytesToHex(randomPrivateKey)),
      });
      const event = new NDKEvent(ndk);
      ndk.connect();
      event.kind = NDKKind.EncryptedDirectMessage;
      event.content = await nip04.encrypt(randomPrivateKey, recipient, message);
      event.tags = [["p", recipient]];
      event.sign();
      try {
        await event.publish();
        notifySuccess("NIP-04 event published");
      } catch (e) {
        console.error(e);
        notifyError("Could not publish NIP-04 event");
      }
    },
    subscribeToNip04DirectMessages: async function () {
      await this.walletSeedGenerateKeyPair();
      await this.initNdkReadOnly();
      let nip04DirectMessageEvents: Set<NDKEvent> = new Set();
      const fetchEventsPromise = new Promise<Set<NDKEvent>>((resolve) => {
        if (!this.lastEventTimestamp) {
          this.lastEventTimestamp = Math.floor(Date.now() / 1000);
        }
        console.log(
          `### Subscribing to NIP-04 direct messages to ${this.seedSignerPublicKey} since ${this.lastEventTimestamp}`
        );
        this.ndk.connect();
        const sub = this.ndk.subscribe(
          {
            kinds: [NDKKind.EncryptedDirectMessage],
            "#p": [this.seedSignerPublicKey],
            since: this.lastEventTimestamp,
          } as NDKFilter,
          { closeOnEose: false, groupable: false }
        );
        sub.on("event", (event: NDKEvent) => {
          console.log("event");
          let content: string;
          try {
            content = nip04.decrypt(
              hexToBytes(this.seedSignerPrivateKey),
              event.pubkey,
              event.content
            );
          } catch (e) {
            console.error("Could not decrypt NIP-04 DM:", e);
            return;
          }
          console.log("NIP-04 DM from", event.pubkey);
          console.log("Content:", content);
          nip04DirectMessageEvents.add(event);
          this.lastEventTimestamp = Math.floor(Date.now() / 1000);
          this.parseMessageForEcash(content);
        });
      });
      try {
        nip04DirectMessageEvents = await fetchEventsPromise;
      } catch (error) {
        console.error("Error fetching contact events:", error);
      }
    },
    sendNip17DirectMessageToNprofile: async function (
      nprofile: string,
      message: string
    ) {
      const result = nip19.decode(nprofile);
      const pubkey: string = (result.data as ProfilePointer).pubkey;
      const relays: string[] | undefined = (result.data as ProfilePointer)
        .relays;
      this.sendNip17DirectMessage(pubkey, message, relays);
    },
    randomTimeUpTo2DaysInThePast: function () {
      return Math.floor(Date.now() / 1000) - Math.floor(Math.random() * 172800);
    },
    sendNip17DirectMessage: async function (
      recipient: string,
      message: string,
      relays?: string[]
    ) {
      await this.walletSeedGenerateKeyPair();
      const randomPrivateKey = generateSecretKey();
      const randomPublicKey = getPublicKey(randomPrivateKey);

      const dmEvent = new NDKEvent();
      dmEvent.kind = 14;
      dmEvent.content = message;
      dmEvent.tags = [["p", recipient]];
      dmEvent.created_at = Math.floor(Date.now() / 1000);
      dmEvent.pubkey = this.seedSignerPublicKey;
      dmEvent.id = dmEvent.getEventHash();
      const dmEventString = JSON.stringify(await dmEvent.toNostrEvent());

      const seedNdk = new NDK({
        signer: this.seedSigner,
        explicitRelayUrls: this.relays,
      });
      const sealEvent = new NDKEvent(seedNdk);
      sealEvent.kind = 13;
      sealEvent.content = nip44.v2.encrypt(
        dmEventString,
        nip44.v2.utils.getConversationKey(
          hexToBytes(this.seedSignerPrivateKey),
          recipient
        )
      );
      sealEvent.created_at = this.randomTimeUpTo2DaysInThePast();
      sealEvent.pubkey = this.seedSignerPublicKey;
      sealEvent.id = sealEvent.getEventHash();
      sealEvent.sig = await sealEvent.sign();
      const sealEventString = JSON.stringify(await sealEvent.toNostrEvent());

      const randomNdk = new NDK({
        explicitRelayUrls: relays ?? this.relays,
        signer: new NDKPrivateKeySigner(bytesToHex(randomPrivateKey)),
      });
      const wrapEvent = new NDKEvent(randomNdk);
      wrapEvent.kind = 1059;
      wrapEvent.tags = [["p", recipient]];
      wrapEvent.content = nip44.v2.encrypt(
        sealEventString,
        nip44.v2.utils.getConversationKey(randomPrivateKey, recipient)
      );
      wrapEvent.created_at = this.randomTimeUpTo2DaysInThePast();
      wrapEvent.pubkey = randomPublicKey;
      wrapEvent.id = wrapEvent.getEventHash();
      wrapEvent.sig = await wrapEvent.sign();

      try {
        randomNdk.connect();
        await wrapEvent.publish();
      } catch (e) {
        console.error(e);
        notifyError("Could not publish NIP-17 event");
      }
    },
    subscribeToNip17DirectMessages: async function () {
      await this.walletSeedGenerateKeyPair();
      await this.initNdkReadOnly();
      let nip17DirectMessageEvents: Set<NDKEvent> = new Set();
      const fetchEventsPromise = new Promise<Set<NDKEvent>>((resolve) => {
        if (!this.lastEventTimestamp) {
          this.lastEventTimestamp = Math.floor(Date.now() / 1000);
        }
        const since = this.lastEventTimestamp - 172800; // last 2 days
        console.log(
          `### Subscribing to NIP-17 direct messages to ${this.seedSignerPublicKey} since ${since}`
        );
        this.ndk.connect();
        const sub = this.ndk.subscribe(
          {
            kinds: [1059 as NDKKind],
            "#p": [this.seedSignerPublicKey],
            since: since,
          } as NDKFilter,
          { closeOnEose: false, groupable: false }
        );

        sub.on("event", (wrapEvent: NDKEvent) => {
          const eventLog = {
            id: wrapEvent.id,
            created_at: wrapEvent.created_at,
          } as NostrEventLog;
          if (this.nip17EventIdsWeHaveSeen.find((e) => e.id === wrapEvent.id)) {
            // console.log(`### Already seen NIP-17 event ${wrapEvent.id} (time: ${wrapEvent.created_at})`);
            return;
          } else {
            console.log(`### New event ${wrapEvent.id}`);
            this.nip17EventIdsWeHaveSeen.push(eventLog);
            // remove all events older than 10 days to keep the list small
            const fourDaysAgo =
              Math.floor(Date.now() / 1000) - 10 * 24 * 60 * 60;
            this.nip17EventIdsWeHaveSeen = this.nip17EventIdsWeHaveSeen.filter(
              (e) => e.created_at > fourDaysAgo
            );
          }
          let dmEvent: NDKEvent;
          let content: string;
          try {
            const wappedContent = nip44.v2.decrypt(
              wrapEvent.content,
              nip44.v2.utils.getConversationKey(
                hexToBytes(this.seedSignerPrivateKey),
                wrapEvent.pubkey
              )
            );
            const sealEvent = JSON.parse(wappedContent) as NostrEvent;
            const dmEventString = nip44.v2.decrypt(
              sealEvent.content,
              nip44.v2.utils.getConversationKey(
                hexToBytes(this.seedSignerPrivateKey),
                sealEvent.pubkey
              )
            );
            dmEvent = JSON.parse(dmEventString) as NDKEvent;
            content = dmEvent.content;
            console.log("### NIP-17 DM from", dmEvent.pubkey);
            console.log("Content:", content);
          } catch (e) {
            console.error(e);
            return;
          }
          nip17DirectMessageEvents.add(dmEvent);
          this.lastEventTimestamp = Math.floor(Date.now() / 1000);
          this.parseMessageForEcash(content);
        });
      });
      try {
        nip17DirectMessageEvents = await fetchEventsPromise;
      } catch (error) {
        console.error("Error fetching contact events:", error);
      }
    },
    parseMessageForEcash: async function (message: string) {
      // first check if the message is a NUT-18 payment payload
      try {
        const payload = PaymentRequest.decodePayload(message);
        if (payload) {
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
          return;
        }
      } catch (e) {
        // console.log("### parsing message for ecash failed");
        return;
      }

      console.log("### parsing message for ecash", message);
      const receiveStore = useReceiveTokensStore();
      const words = message.split(" ");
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
