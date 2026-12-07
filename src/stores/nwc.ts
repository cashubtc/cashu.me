import { defineStore } from "pinia";
import { useLocalStorage } from "@vueuse/core";
import { effectScope, markRaw, watch, type EffectScope } from "vue";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import {
  finalizeEvent,
  nip04,
  generateSecretKey,
  getPublicKey,
  type Event,
} from "nostr-tools";
import {
  publishRelayEvent,
  queryRelayEvents,
  subscribeToBackdatedRelayEvents,
} from "src/js/nostr-relays";
import { useMintsStore } from "./mints";
import { useWalletStore, InvoiceHistory } from "./wallet";
import { useProofsStore } from "./proofs";
import { notifyWarning } from "../js/notify";
import { useNostrStore } from "./nostr";
import { decode as decodeBolt11 } from "light-bolt11-decoder";

type NWCConnection = {
  walletPublicKey: string;
  walletPrivateKey: string;
  connectionSecret: string;
  connectionPublicKey: string;
  allowanceLeft: number;
  processedRequestIds?: string[];
};

type NWCCommand = {
  method: string;
  params: any;
};

type NWCTransaction = {
  type: string;
  invoice: string;
  description: string | null;
  preimage: string | null;
  payment_hash: string | null;
  amount: number;
  fees_paid: number | null;
  created_at: number;
  settled_at: number | null;
  expires_at: number | null;
};

type NWCResult = {
  result_type: string;
  result: any;
};

type NWCError = {
  result_type: string;
  error: {
    code: string;
    message: string;
  };
};

const NWCKind = {
  NWCInfo: 13194,
  NWCRequest: 23194,
  NWCResponse: 23195,
};

const NWC_SUBSCRIPTION_WINDOW_SECONDS = 86400; // 24 hours
const NWC_MAX_TRACKED_REQUEST_IDS = 1000;

export const useNWCStore = defineStore("nwc", {
  state: () => ({
    nwcEnabled: useLocalStorage<boolean>("cashu.nwc.enabled", false),
    connections: useLocalStorage<NWCConnection[]>("cashu.nwc.connections", []),
    seenCommandsUntil: useLocalStorage<number>(
      "cashu.nwc.seenCommandsUntil",
      0
    ),
    supportedMethods: [
      "pay_invoice",
      "make_invoice",
      "get_balance",
      "get_info",
      "list_transactions",
      "lookup_invoice",
    ],
    blocking: false,
    listenerScope: null as EffectScope | null,
    showNWCDialog: false,
    showNWCData: { connection: {} as NWCConnection, connectionString: "" },
  }),
  getters: {},
  actions: {
    // ––––---------- NWC Command Handlers ––––----------
    handleGetInfo: async function (nwcCommand: NWCCommand) {
      console.log("### get_info", nwcCommand.method);
      return {
        result_type: "get_info",
        result: {
          alias: "Cashu.me",
          color: "#FF0000",
          pubkey: this.connections[0].walletPublicKey,
          network: "mainnet",
          block_height: 1,
          block_hash: "blockchain disrespectoor",
          methods: this.supportedMethods,
        },
      };
    },
    handleGetBalance: async function (nwcCommand: NWCCommand) {
      const mintsStore = useMintsStore() as any;
      console.log("### get_balance", nwcCommand.method);
      return {
        result_type: "get_balance",
        result: {
          balance: mintsStore.totalUnitBalance * 1000,
        },
      };
    },
    handlePayInvoice: async function (nwcCommand: NWCCommand) {
      const invoice = nwcCommand.params.invoice;
      const amountMsat = nwcCommand.params.amount;
      console.log("### pay_invoice", nwcCommand.method);
      console.log("### invoice", invoice);
      console.log("### amountMsat", amountMsat);
      // pay invoice
      const walletStore = useWalletStore();
      const proofsStore = useProofsStore();
      const mintStore = useMintsStore();
      try {
        await walletStore.decodeRequest(invoice);
      } catch (e) {
        console.log("### error decoding invoice", e);
        return {
          result_type: nwcCommand.method,
          error: { code: "INTERNAL", message: "Invalid invoice" },
        } as NWCError;
      }
      // expect that the melt quote was requested
      if (
        walletStore.payInvoiceData.meltQuote.response.amount == 0 ||
        walletStore.payInvoiceData.meltQuote.error
      ) {
        notifyWarning("NWC: Error requesting melt quote");
        return {
          result_type: nwcCommand.method,
          error: { code: "INTERNAL", message: "Error requesting melt quote" },
        } as NWCError;
      }
      const maximumAmount =
        walletStore.payInvoiceData.meltQuote.response.amount +
        walletStore.payInvoiceData.meltQuote.response.fee_reserve;
      if (mintStore.activeUnit != "sat") {
        notifyWarning("NWC: Active unit must be sats");
        return {
          result_type: nwcCommand.method,
          error: { code: "INTERNAL", message: "Your active must be sats" },
        } as NWCError;
      }
      if (maximumAmount > this.connections[0].allowanceLeft) {
        notifyWarning("NWC: Allowance exceeded");
        return {
          result_type: nwcCommand.method,
          error: { code: "QUOTA_EXCEEDED", message: "Your quota has exceeded" },
        } as NWCError;
      }
      try {
        const meltData = await walletStore.meltInvoiceData();
        const paidAmount =
          walletStore.payInvoiceData.meltQuote.response.amount +
          walletStore.payInvoiceData.meltQuote.response.fee_reserve -
          proofsStore.sumProofs(meltData.change ?? []);
        this.connections[0].allowanceLeft -= paidAmount;
        return {
          result_type: nwcCommand.method,
          result: {
            // preimage: meltData.preimage,
          },
        };
      } catch (e) {
        return {
          result_type: nwcCommand.method,
          error: { code: "INTERNAL", message: "Could not pay invoice" },
        } as NWCError;
      }
    },
    handleMakeInvoice: async function (nwcCommand: NWCCommand) {
      const { amount, description, expiry } = nwcCommand.params;
      console.log("### make_invoice");
      console.log("### amount", amount); // msats
      console.log("### description", description);
      console.log("### expiry", expiry); // seconds
      // make invoice
      const walletStore = useWalletStore();
      const wallet = await walletStore.activeWallet();
      const quote = await walletStore.requestMintBolt11(amount / 1000, wallet);
      if (!quote) {
        // requesting mint invoice can fail if no mint was selected yet
        // the error will have been shown as a notification
        // TODO: make requestMintBolt11 throw and return useful message
        return {
          result_type: nwcCommand.method,
          error: {
            code: "INTERNAL",
            message: "failed to request mint invoice",
          },
        };
      }

      walletStore.mintOnPaidBolt11(quote.quote, false, true);

      return {
        result_type: nwcCommand.method,
        result: {
          type: "incoming",
          invoice: quote?.request,
          description,
          amount,
        },
      };
    },
    handleListTransactions: async function (nwcCommand: NWCCommand) {
      console.log("### list_transactions", nwcCommand.method);
      const walletStore = useWalletStore();
      const from = nwcCommand.params.from || 0;
      const until = nwcCommand.params.until || Math.floor(Date.now() / 1000);
      const limit = nwcCommand.params.limit || 10;
      const offset = nwcCommand.params.offset || 0;
      const unpaid = nwcCommand.params.unpaid || false;
      const type = nwcCommand.params.type || undefined;

      const invoiceHistory = walletStore.invoiceHistory;
      const transactionsHistory = invoiceHistory
        .filter((invoice) => {
          const date = new Date(invoice.date);
          const created_at = Math.floor(date.getTime() / 1000);
          if (from && created_at < from) {
            return false;
          }
          if (until && created_at > until) {
            return false;
          }
          if (type && type == "incoming" && invoice.amount < 0) {
            return false;
          }
          if (type && type == "outgoing" && invoice.amount > 0) {
            return false;
          }
          if (unpaid && invoice.status == "paid") {
            return false;
          }
          return true;
        })
        .slice(offset, offset + limit);
      // now create an array "transactions" out of nwcTransaction from transactionsHistory
      //
      // type = "incoming" if amount > 0 else "outgoing"
      // amount = abs(amount)
      // created_at = unix timestamp of date
      // settled_at = unix timestamp of date if status == "paid" else null

      // According to the NWC spec (NIP47): "Transactions are returned in descending order of creation time."
      const transactions = transactionsHistory
        .map(this.mapToNwcTransaction)
        .sort((a, b) => b.created_at - a.created_at);

      return {
        result_type: "list_transactions",
        result: {
          transactions: transactions,
        },
      };
    },
    handleLookupInvoice: async function (nwcCommand: NWCCommand) {
      let hash = nwcCommand.params.payment_hash;
      if (!hash) {
        const bolt11 = nwcCommand.params.invoice;
        const decoded = bolt11 ? decodeBolt11(bolt11) : null;
        // @ts-ignore
        hash = decoded?.sections.find((s) => s.name === "payment_hash")?.value;
      }
      if (!hash) {
        return {
          result_type: nwcCommand.method,
          error: { code: "OTHER", message: "invoice or payment_hash required" },
        };
      }

      console.log("### lookup_invoice");
      const walletStore = useWalletStore();
      const invoiceHistory = walletStore.invoiceHistory;

      for (const inv of invoiceHistory) {
        const decoded = decodeBolt11(nwcCommand.params.invoice);
        // @ts-ignore
        const invHash = decoded.sections.find(
          (s) => s.name === "payment_hash"
        )?.value;
        if (invHash === hash) {
          return {
            result_type: nwcCommand.method,
            result: this.mapToNwcTransaction(inv),
          };
        }
      }

      return {
        result_type: nwcCommand.method,
        error: {
          code: "NOT_FOUND",
          message: "invoice not found",
        },
      };
    },
    mapToNwcTransaction(invoice: InvoiceHistory): NWCTransaction {
      const type = invoice.amount > 0 ? "incoming" : "outgoing";
      const amount = Math.abs(invoice.amount) * 1000;
      const created_at = Math.floor(new Date(invoice.date).getTime() / 1000);
      const settled_at =
        invoice.status == "paid"
          ? Math.floor(new Date(invoice.date).getTime() / 1000)
          : null;
      return {
        type: type,
        invoice: invoice.request,
        description: invoice.memo,
        amount: amount,
        fees_paid: 0,
        created_at: created_at,
        settled_at: settled_at,
      } as NWCTransaction;
    },
    // ––––---------- NWC Connection ––––----------
    replyNWC: async function (
      result: NWCResult | NWCError,
      event: Event,
      conn: NWCConnection,
      relays: readonly string[] = useNostrStore().relays
    ) {
      const key = hexToBytes(conn.walletPrivateKey);
      const reply = finalizeEvent(
        {
          kind: NWCKind.NWCResponse,
          created_at: Math.floor(Date.now() / 1000),
          tags: [
            ["p", event.pubkey],
            ["e", event.id],
          ],
          content: await nip04.encrypt(
            key,
            event.pubkey,
            JSON.stringify(result)
          ),
        },
        key
      );
      await publishRelayEvent(relays, reply);
    },
    parseNWCCommand: async function (
      command: string,
      event: Event,
      conn: NWCConnection,
      relays?: readonly string[]
    ) {
      // parse command to JSON object {method: 'pay_invoice', params: {invoice: '1234'}}
      const nwcCommand: NWCCommand = JSON.parse(command);
      let result: NWCResult | NWCError;
      // parse "get_info" without params
      if (nwcCommand.method == "get_info") {
        result = await this.handleGetInfo(nwcCommand);
      } else if (nwcCommand.method == "get_balance") {
        result = await this.handleGetBalance(nwcCommand);
      } else if (nwcCommand.method == "pay_invoice") {
        if (this.blocking) {
          result = {
            result_type: nwcCommand.method,
            error: {
              code: "INTERNAL",
              message: "Already processing a payment.",
            },
          } as NWCError;
        } else {
          this.blocking = true;
          try {
            result = await this.handlePayInvoice(nwcCommand);
          } catch (e) {
            return;
          } finally {
            this.blocking = false;
          }
        }
      } else if (nwcCommand.method === "make_invoice") {
        result = await this.handleMakeInvoice(nwcCommand);
      } else if (nwcCommand.method == "list_transactions") {
        result = await this.handleListTransactions(nwcCommand);
      } else if (nwcCommand.method === "lookup_invoice") {
        result = await this.handleLookupInvoice(nwcCommand);
      } else {
        console.log("### method not supported", nwcCommand.method);
        result = {
          result_type: nwcCommand.method,
          error: { code: "NOT_IMPLEMENTED", message: "Method not supported" },
        } as NWCError;
      }
      await this.replyNWC(result, event, conn, relays);
    },
    getConnectionString: function (connection: NWCConnection) {
      const walletPublicKeyHex = connection.walletPublicKey;
      const connectionSecretHex = connection.connectionSecret;
      const nostrStore = useNostrStore();
      return `nostr+walletconnect://${walletPublicKeyHex}?relay=${nostrStore.relays.join(
        "&relay="
      )}&secret=${connectionSecretHex}`;
    },
    generateNWCConnection: function () {
      // Only one connection is supported.
      if (!this.connections.length) {
        const walletKey = generateSecretKey();
        const clientKey = generateSecretKey();
        this.connections = [
          {
            walletPublicKey: getPublicKey(walletKey),
            walletPrivateKey: bytesToHex(walletKey),
            connectionSecret: bytesToHex(clientKey),
            connectionPublicKey: getPublicKey(clientKey),
            allowanceLeft: 1000,
          },
        ];
      }
      return this.connections[0];
    },
    listenToNWCCommands: function () {
      if (this.listenerScope) return;

      const nostr = useNostrStore();
      const scope = markRaw(effectScope(true));
      this.listenerScope = scope;
      scope.run(() =>
        watch(
          () => (this.nwcEnabled ? [...nostr.relays] : null),
          async (relays, _, onCleanup) => {
            if (!relays) return;
            const conn = this.generateNWCConnection();
            const subscription = subscribeToBackdatedRelayEvents(
              relays,
              () => ({
                kinds: [NWCKind.NWCRequest],
                since:
                  Math.floor(Date.now() / 1000) -
                  NWC_SUBSCRIPTION_WINDOW_SECONDS,
                authors: [conn.connectionPublicKey],
                "#p": [conn.walletPublicKey],
              }),
              (event) => void this.receiveNWCRequest(event, conn, relays)
            );
            let active = true;
            onCleanup(() => {
              active = false;
              void subscription.close();
            });

            try {
              const info = await queryRelayEvents(relays, {
                kinds: [NWCKind.NWCInfo],
                authors: [conn.walletPublicKey],
                limit: 1,
              });
              if (!active || info.length) return;
              const event = finalizeEvent(
                {
                  kind: NWCKind.NWCInfo,
                  created_at: Math.floor(Date.now() / 1000),
                  tags: [],
                  content: this.supportedMethods.join(" "),
                },
                hexToBytes(conn.walletPrivateKey)
              );
              await publishRelayEvent(relays, event);
            } catch {
              console.error("Could not publish NWC info");
            }
          },
          { immediate: true }
        )
      );
    },
    receiveNWCRequest: async function (
      event: Event,
      conn: NWCConnection,
      relays: readonly string[]
    ) {
      const now = Math.floor(Date.now() / 1000);
      const expiration = event.tags.find(
        ([name]) => name === "expiration"
      )?.[1];
      if (
        !this.nwcEnabled ||
        event.created_at < now - NWC_SUBSCRIPTION_WINDOW_SECONDS ||
        Number(expiration) <= now
      )
        return;
      const processed = (conn.processedRequestIds ??= []);
      if (processed.includes(event.id)) return;

      try {
        const command = nip04.decrypt(
          hexToBytes(conn.walletPrivateKey),
          event.pubkey,
          event.content
        );
        processed.push(event.id);
        if (processed.length > NWC_MAX_TRACKED_REQUEST_IDS) processed.shift();
        this.connections = [...this.connections];
        await this.parseNWCCommand(command, event, conn, relays);
      } catch {
        console.error("Could not process NWC request");
      }
    },
    unsubscribeNWC: function () {
      this.listenerScope?.stop();
      this.listenerScope = null;
    },
  },
});
