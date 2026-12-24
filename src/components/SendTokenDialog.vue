<template>
  <q-dialog
    v-model="showSendTokens"
    maximized
    backdrop-filter="blur(2px) brightness(60%)"
    transition-show="fade"
    transition-hide="fade"
    no-backdrop-dismiss
    @keydown.esc="showSendTokens = false"
  >
    <q-card class="q-pa-none q-pt-none qcard">
      <!--  enter send data (full-screen) -->
      <div
        v-if="!sendData.tokens"
        class="column fit send-fullscreen"
        :class="$q.dark.isActive ? 'bg-dark' : 'bg-white'"
      >
        <!-- Header -->
        <div class="row items-center q-pa-md" style="position: relative">
          <q-btn
            v-close-popup
            flat
            round
            icon="close"
            color="grey"
            class="floating-close-btn"
          />
          <div class="col text-center fixed-title-height">
            <q-item-label
              class="dialog-header q-mt-sm"
              :class="$q.dark.isActive ? 'text-white' : 'text-black'"
            >
              {{ $t("SendTokenDialog.title") }}
            </q-item-label>
          </div>
          <div
            class="row items-center q-gutter-sm"
            style="position: absolute; right: 16px"
          >
            <q-btn
              flat
              dense
              color="primary"
              round
              @click="showLockInput = !showLockInput"
            >
              <LockIcon size="1.2em" />
              <q-tooltip>{{
                $t("SendTokenDialog.actions.lock.label")
              }}</q-tooltip>
            </q-btn>
            <q-btn
              flat
              dense
              size="lg"
              color="primary"
              class="tap-target"
              @click="toggleUnit()"
              :disable="sendData.paymentRequest?.unit === activeUnit"
              :label="activeUnitLabel"
            />
          </div>
        </div>

        <!-- Payment request info -->
        <div v-if="sendData.paymentRequest" class="row justify-center q-pt-sm">
          <div
            class="col-12 col-sm-11 col-md-8 q-px-lg"
            style="max-width: 600px"
          >
            <PaymentRequestInfo :request="sendData.paymentRequest" />
          </div>
        </div>

        <!-- Mint selection -->
        <div class="row justify-center">
          <div
            class="col-12 col-sm-11 col-md-8 q-px-lg q-mb-sm"
            style="max-width: 600px"
          >
            <ChooseMint />
            <q-banner
              v-if="paymentRequestMintWarning"
              dense
              rounded
              class="bg-red-1 text-red-9 q-mt-sm"
            >
              {{ paymentRequestMintWarning }}
            </q-banner>
            <div
              v-if="paymentRequestMethodFee > 0"
              class="text-caption text-grey-6 text-center q-mt-xs"
            >
              {{
                $t("SendTokenDialog.payment_request.method_fee", {
                  fee: formatCurrency(paymentRequestMethodFee, activeUnit),
                })
              }}
            </div>
          </div>
        </div>

        <!-- Amount display -->
        <div class="col column items-center justify-center q-px-lg amount-area">
          <!-- Floating P2PK input overlay -->
          <transition
            appear
            enter-active-class="animated fadeIn"
            leave-active-class="animated fadeOut"
          >
            <div v-if="showLockInput" class="p2pk-overlay">
              <div class="row justify-center">
                <div class="col-12 q-px-lg" style="max-width: 600px">
                  <div class="row items-center">
                    <div :class="!sendData.p2pkPubkey ? 'col-8' : 'col-12'">
                      <q-input
                        v-model="sendData.p2pkPubkey"
                        :label="
                          sendData.p2pkPubkey && !isLocked
                            ? $t(
                                'SendTokenDialog.inputs.p2pk_pubkey.label_invalid'
                              )
                            : $t('SendTokenDialog.inputs.p2pk_pubkey.label')
                        "
                        outlined
                        clearable
                        :color="sendData.p2pkPubkey && !isLocked ? 'red' : ''"
                        @keyup.enter="lockTokens"
                      />
                    </div>
                    <div class="col-4 q-pl-sm" v-if="!sendData.p2pkPubkey">
                      <q-btn
                        unelevated
                        v-if="canPasteFromClipboard"
                        icon="content_paste"
                        @click="pasteToP2PKField"
                      >
                        <q-tooltip>{{
                          $t(
                            "SendTokenDialog.actions.paste_p2pk_pubkey.tooltip_text"
                          )
                        }}</q-tooltip>
                      </q-btn>
                      <q-btn
                        align="center"
                        flat
                        outline
                        color="primary"
                        round
                        @click="showCamera"
                      >
                        <ScanIcon size="1.5em" />
                      </q-btn>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </transition>
          <AmountInputComponent
            v-if="!showLockInput"
            v-model="sendData.amount"
            :muted="insufficientFunds"
            :enabled="!sendData.tokens && !paymentRequestAmountFixed"
            :show-fiat-conversion="!insufficientFunds"
            @enter="sendTokens"
            @fiat-mode-changed="fiatKeyboardMode = $event"
          >
            <template #overlay>
              <q-badge
                v-if="isLocked && !showLockInput"
                rounded
                color="positive"
                class="locked-badge"
              >
                <LockIcon
                  size="1.3em"
                  style="margin-right: 6px; margin-bottom: 4px"
                />
                <span
                  class="text-caption text-weight-medium"
                  style="font-size: 14px"
                  >locked</span
                >
              </q-badge>
              <div
                v-if="insufficientFunds && sendData.amount"
                outline
                rounded
                size="md"
                class="amount-warning-badge"
              >
                <transition name="wobble" mode="out-in" appear>
                  <span
                    v-if="insufficientFunds && sendData.amount"
                    :key="'warn-text-' + String(sendData.amount ?? '')"
                    class="text-caption text-weight-medium text-grey-6"
                    style="font-size: 16px; display: inline-block"
                  >
                    {{
                      $t(
                        "PayInvoiceDialog.invoice.balance_too_low_warning_text"
                      )
                    }}
                  </span>
                </transition>
              </div>
            </template>
          </AmountInputComponent>
        </div>

        <!-- Numeric keypad -->
        <div class="bottom-panel">
          <div v-if="!paymentRequestAmountFixed" class="keypad-wrapper">
            <NumericKeyboard
              :force-visible="true"
              :hide-close="true"
              :hide-enter="true"
              :hide-comma="
                (activeUnit === 'sat' || activeUnit === 'msat') &&
                !fiatKeyboardMode
              "
              :model-value="String(sendData.amount ?? 0)"
              @update:modelValue="(val: string | number) => (sendData.amount = Number(val))"
              @done="sendTokens"
            />
          </div>
          <!-- Send action below keyboard -->
          <div class="row justify-center q-pb-lg q-pt-sm">
            <div
              class="col-12 col-sm-11 col-md-8 q-px-md"
              style="max-width: 600px; max-height: 60px"
            >
              <SendPaymentRequest
                v-if="sendData.paymentRequest"
                :button-label="$t('SendTokenDialog.actions.pay.label')"
                :disable="paymentRequestButtonDisabled"
                :show-details="false"
                :full-width="true"
                :button-rounded="true"
                :button-dense="false"
                :button-unelevated="true"
                button-size="lg"
                button-color="primary"
                :button-class="[]"
                :prepare-token="preparePaymentRequestTokens"
                @success="handlePaymentRequestSuccess"
              />
              <q-btn
                v-else
                class="full-width"
                unelevated
                size="lg"
                :disable="
                  sendingEcash ||
                  sendData.amount == null ||
                  sendData.amount <= 0 ||
                  insufficientFunds ||
                  (sendData.p2pkPubkey != '' &&
                    !isValidPubkey(sendData.p2pkPubkey))
                "
                data-testid="send-ecash"
                @click="sendTokens"
                color="primary"
                rounded
                type="submit"
                :loading="sendingEcash"
              >
                {{ $t("SendTokenDialog.actions.send.label") }}
                <template v-slot:loading>
                  <q-spinner class="q-mr-sm" />
                  <span>{{
                    $t("SendTokenDialog.actions.send.in_progress")
                  }}</span>
                </template>
              </q-btn>
            </div>
          </div>
        </div>
      </div>

      <!-- show ecash details -->
      <div v-else class="text-center">
        <DisplayTokenComponent />
      </div>
    </q-card>
  </q-dialog>
</template>
<script lang="ts">
import { defineComponent } from "vue";
import { MintInfo } from "@cashu/cashu-ts";
import { useSendTokensStore } from "src/stores/sendTokensStore";
import { toPaymentRequest } from "src/stores/payment-request";
import { lockedSendRecorded } from "src/js/locked-send-journal";
import { sumProofAmounts } from "src/js/proofs";
import { useWalletStore } from "src/stores/wallet";
import { type MutexPriority, useUiStore } from "src/stores/ui";
import { useProofsStore } from "src/stores/proofs";
import { useMintsStore } from "src/stores/mints";
import { useTokensStore } from "src/stores/tokens";
import { getShortUrl } from "src/js/wallet-helpers";
import { notifyApiError } from "src/js/notify";
import { useSettingsStore } from "src/stores/settings";
import { useTransactionWorkerStore } from "src/stores/transactionWorker";
import { usePriceStore } from "src/stores/price";
import { useCameraStore } from "src/stores/camera";
import { useP2PKStore } from "src/stores/p2pk";
import { mapActions, mapState, mapWritableState } from "pinia";
import ChooseMint from "components/ChooseMint.vue";
import NumericKeyboard from "components/NumericKeyboard.vue";
import DisplayTokenComponent from "components/DisplayTokenComponent.vue";
import AmountInputComponent from "components/AmountInputComponent.vue";
import SendPaymentRequest from "components/SendPaymentRequest.vue";
import PaymentRequestInfo from "components/PaymentRequestInfo.vue";
import {
  ChevronLeft as ChevronLeftIcon,
  Clipboard as ClipboardIcon,
  FileText as FileTextIcon,
  Lock as LockIcon,
  Scan as ScanIcon,
} from "lucide-vue-next";
declare const windowMixin: any;
export default defineComponent({
  name: "SendTokenDialog",
  mixins: [windowMixin],
  components: {
    ChooseMint,
    NumericKeyboard,
    DisplayTokenComponent,
    AmountInputComponent,
    SendPaymentRequest,
    PaymentRequestInfo,
    ScanIcon,
    LockIcon,
  },
  props: {},
  data: function () {
    return {
      fiatKeyboardMode: false as boolean,
      sendingEcash: false as boolean,
    };
  },
  computed: {
    ...mapWritableState(useSendTokensStore, [
      "showSendTokens",
      "showLockInput",
      "sendData",
    ]),
    ...mapWritableState(useCameraStore, ["camera", "hasCamera"]),
    ...mapState(useUiStore, [
      "tickerShort",
      "canPasteFromClipboard",
      "globalMutexLock",
      "ndefSupported",
      "webShareSupported",
    ]),
    ...mapWritableState(useUiStore, ["showNumericKeyboard"]),
    ...mapState(useMintsStore, [
      "mints",
      "activeProofs",
      "activeUnit",
      "activeUnitLabel",
      "activeUnitCurrencyMultiplyer",
      "activeMintUrl",
      "activeBalance",
    ]),
    ...mapState(useSettingsStore, [
      "checkSentTokens",
      "includeFeesInSendAmount",
      "nfcEncoding",
      "useNumericKeyboard",
    ]),
    ...mapState(usePriceStore, [
      "bitcoinPrice",
      "bitcoinPrices",
      "currentCurrencyPrice",
    ]),
    ...mapState(useSettingsStore, ["bitcoinPriceCurrency"]),
    insufficientFunds: function (): boolean {
      if (this.sendData.amount == null) return false;
      return (
        this.activeBalance <
        this.sendData.amount * this.activeUnitCurrencyMultiplyer +
          this.paymentRequestMethodFee
      );
    },
    // canSpendOffline: function (): boolean {
    //   if (!this.sendData.amount) {
    //     return false;
    //   }
    //   // check if entered amount is the same as the result of coinSelect(spendableProofs(activeProofs), amount)
    //   try {
    //     let spendableProofs = this.spendableProofs(
    //       this.activeProofs,
    //       this.sendData.amount * this.activeUnitCurrencyMultiplyer
    //     );
    //     const mints = useMintsStore() as any;
    //     const mintWallet = this.mintWalletSync(
    //       mints.activeMintUrl,
    //       mints.activeUnit
    //     );
    //     let selectedProofs = this.coinSelect(
    //       spendableProofs,
    //       mintWallet,
    //       this.sendData.amount * this.activeUnitCurrencyMultiplyer,
    //       this.includeFeesInSendAmount
    //     );
    //     const feesToAdd = this.includeFeesInSendAmount
    //       ? this.getFeesForProofs(selectedProofs)
    //       : 0;
    //     const sumSelectedProofs = selectedProofs
    //       .flat()
    //       .reduce((sum: number, el: any) => (sum += el.amount), 0);
    //     return (
    //       sumSelectedProofs ==
    //       this.sendData.amount * this.activeUnitCurrencyMultiplyer + feesToAdd
    //     );
    //   } catch (error: any) {
    //     console.error(error);
    //     return false;
    //   }
    // },
    isLocked: function (): boolean {
      return Boolean(
        this.sendData.p2pkPubkey != "" &&
          this.isValidPubkey(this.sendData.p2pkPubkey)
      );
    },
    // Melt methods the selected mint offers in the active unit (NUT-05).
    activeMintMeltMethods(): string[] {
      const info = this.mints.find((m) => m.url === this.activeMintUrl)?.info;
      if (!info) return [];
      try {
        const { disabled, params } = new MintInfo(info).isSupported(5);
        return disabled
          ? []
          : params
              .filter((m) => m.unit === this.activeUnit)
              .map((m) => m.method);
      } catch {
        return [];
      }
    },
    // The fee a request adds when paid from a mint off its list (NUT-18 `mf`).
    paymentRequestMethodFee(): number {
      if (!this.sendData.paymentRequest?.supportedMethods?.length) return 0;
      try {
        return toPaymentRequest(this.sendData.paymentRequest)
          .feesFor(this.activeMintUrl, this.activeMintMeltMethods)
          .toNumber();
      } catch {
        return 0;
      }
    },
    paymentRequestAmountFixed(): boolean {
      return this.sendData.paymentRequest?.amount != null;
    },
    // Only a strict mint list blocks the send; a preferred one (NUT-18 `mp`) does not.
    selectedMintViolatesRequest(): boolean {
      if (!this.sendData.paymentRequest) return false;
      const request = toPaymentRequest(this.sendData.paymentRequest);
      return (
        !!request.isMintListStrict && !request.includesMint(this.activeMintUrl)
      );
    },
    // Why the selected mint or unit cannot pay the request; cashu-ts rejects the same cases.
    paymentRequestMintWarning(): string {
      const request = this.sendData.paymentRequest;
      if (!request) return "";
      let error = "";
      if (this.selectedMintViolatesRequest) {
        error = "mint_not_allowed_by_request";
      } else if (request.unit && request.unit !== this.activeUnit) {
        error = "unit_not_matching_request";
      } else if (
        request.supportedMethods?.length &&
        !request.supportedMethods.some((m) =>
          this.activeMintMeltMethods.includes(m.method)
        )
      ) {
        error = "mint_lacks_request_methods";
      }
      return error
        ? (this.$t(`SendTokenDialog.errors.${error}`, {
            unit: request.unit?.toUpperCase(),
          }) as string)
        : "";
    },
    paymentRequestButtonDisabled(): boolean {
      if (!this.sendData.paymentRequest) {
        return true;
      }
      if (
        this.sendData.amount == null ||
        this.sendData.amount <= 0 ||
        this.insufficientFunds
      ) {
        return true;
      }
      if (this.globalMutexLock) {
        return true;
      }
      return !!this.paymentRequestMintWarning;
    },
  },
  watch: {
    activeMintUrl: function (newUrl, oldUrl) {
      // When the user switches mint inside the Pay-PaymentRequest sheet, any
      // proofs we already prepared belong to the previous mint (and embed
      // that mint URL in the serialized token). Drop them so the next pay
      // attempt rebuilds from the newly-selected mint.
      if (!this.showSendTokens) return;
      if (!this.sendData.paymentRequest) return;
      if (!newUrl || !oldUrl || newUrl === oldUrl) return;
      useSendTokensStore().invalidatePreparedPaymentRequestToken();
    },
    activeUnit: function (newUnit, oldUnit) {
      // When the user switches active unit (e.g. from sat to usd or vice-versa) inside
      // the Pay-PaymentRequest sheet, any proofs we already prepared belong to the
      // previous unit. Drop them so the next pay attempt rebuilds with the new unit.
      if (!this.showSendTokens) return;
      if (!this.sendData.paymentRequest) return;
      if (!newUnit || !oldUnit || newUnit === oldUnit) return;
      useSendTokensStore().invalidatePreparedPaymentRequestToken();
    },
    showSendTokens: function (val) {
      if (val) {
        this.$nextTick(() => {
          // if we're entering the amount etc, show the keyboard
          if (!this.sendData.tokensBase64.length) {
            this.showNumericKeyboard = true;
          } else {
            this.showNumericKeyboard = false;
          }
        });

        // if we open the dialog from the history, let's check the
        if (
          this.sendData.historyToken &&
          this.sendData.historyToken.amount < 0 &&
          this.sendData.historyToken.status === "pending"
        ) {
          if (!this.checkSentTokens) {
            console.log(
              "settingsStore.checkSentTokens is disabled, skipping token check"
            );
            return;
          }
          this.addOutgoingTokenToChecker(
            this.sendData.historyToken.token,
            true
          );
          this.onTokenPaid(this.sendData.historyToken).catch((error: any) => {
            console.error("Could not start token status checker", error);
          });
        }
      } else {
        clearInterval(this.qrInterval);
        this.sendData.tokensBase64 = "";
        this.sendData.historyToken = undefined;
        this.sendData.paymentRequest = undefined;
      }
    },
  },
  methods: {
    ...mapActions(useTransactionWorkerStore, ["addOutgoingTokenToChecker"]),
    ...mapActions(useWalletStore, [
      "send",
      "sendToLock",
      "sendToRequest",
      "coinSelect",
      "spendableProofs",
      "getFeesForProofs",
      "onTokenPaid",
      "mintWallet",
      "checkTokenSpendable",
    ]),
    ...mapActions(useProofsStore, ["serializeProofs"]),
    ...mapActions(useTokensStore, [
      "addPendingToken",
      "setTokenPaid",
      "deleteToken",
    ]),
    ...mapActions(useP2PKStore, ["isValidPubkey", "maybeConvertNpub"]),
    ...mapActions(useCameraStore, ["closeCamera", "showCamera"]),
    ...mapActions(useUiStore, ["formatCurrency"]),
    ...mapActions(useMintsStore, ["toggleUnit"]),
    handlePaymentRequestSuccess: function () {
      this.showSendTokens = false;
    },
    // Prepares the token for `paymentRequest`: the request the caller will
    // deliver to, even if the dialog's request changes meanwhile.
    preparePaymentRequestTokens: async function (
      paymentRequest = this.sendData.paymentRequest
    ) {
      if (!paymentRequest) {
        return undefined;
      }
      if (this.sendData.tokensBase64) {
        return this.sendData.tokensBase64;
      }
      if (this.sendData.amount == null || this.sendData.amount <= 0) {
        throw new Error(
          this.$t("SendTokenDialog.errors.amount_required") as string
        );
      }
      if (this.insufficientFunds) {
        throw new Error(
          this.$t(
            "PayInvoiceDialog.invoice.balance_too_low_warning_text"
          ) as string
        );
      }
      const sendAmount = Math.floor(
        this.sendData.amount * this.activeUnitCurrencyMultiplyer
      );
      const mintWallet = await this.mintWallet(
        this.activeMintUrl,
        this.activeUnit,
        true
      );
      const request = toPaymentRequest(paymentRequest);
      const { sendProofs } = await this.sendToRequest(
        this.activeProofs,
        mintWallet,
        request,
        request.amount == null ? sendAmount : undefined
      );
      // History keeps the requested amount, as for ecash sends; the request's fees go in `fee`.
      const requestedAmount = request.amount?.toNumber() ?? sendAmount;
      const fee = sumProofAmounts(sendProofs) - requestedAmount;
      const serialized = this.serializeProofs(sendProofs);
      if (!serialized) {
        throw new Error(
          this.$t("SendTokenDialog.errors.serialization_failed") as string
        );
      }
      this.sendData.tokens = "";
      this.sendData.tokensBase64 = serialized;
      this.sendData.historyAmount = -requestedAmount;
      const historyToken = {
        amount: -requestedAmount,
        fee,
        token: serialized,
        unit: this.activeUnit,
        mint: this.activeMintUrl,
        paymentRequest,
        status: "pending",
      };
      // The proofs have already left the wallet: a failed history write must
      // not stop the payment from being delivered.
      try {
        (historyToken as any).id = await this.addPendingToken(historyToken);
        lockedSendRecorded(sendProofs);
      } catch (error: any) {
        notifyApiError(
          error,
          this.$t("wallet.notifications.history_save_failed") as string
        );
      }
      if (!this.g.offline) {
        this.onTokenPaid(historyToken);
      }
      this.sendData.historyToken = historyToken as any;
      return serialized;
    },
    lockTokens: async function (mutexPriority: MutexPriority = "normal") {
      if (!this.sendData.amount) {
        throw new Error("Amount is required");
      }
      const sendAmount = Math.floor(
        this.sendData.amount * this.activeUnitCurrencyMultiplyer
      );
      try {
        // keep firstProofs, send scndProofs and delete them (invalidate=true)
        const mintWallet = await this.mintWallet(
          this.activeMintUrl,
          this.activeUnit,
          true
        );
        const { sendProofs } = await this.sendToLock(
          this.activeProofs,
          mintWallet,
          sendAmount,
          this.sendData.p2pkPubkey,
          mutexPriority
        );
        const tokensBase64 = this.serializeProofs(sendProofs);
        const historyToken = {
          amount: -this.sendData.amount,
          token: tokensBase64,
          unit: this.activeUnit,
          mint: this.activeMintUrl,
        };
        // The proofs have already left the wallet: the token must still be
        // shown if the history write fails.
        let savedToHistory = true;
        try {
          (historyToken as any).id = await this.addPendingToken(
            historyToken as any
          );
          lockedSendRecorded(sendProofs);
        } catch (error: any) {
          savedToHistory = false;
          notifyApiError(
            error,
            this.$t("wallet.notifications.history_save_failed") as string
          );
        }
        // Show the token unless the user moved on during the write (closed
        // the dialog or opened another token); it is in history then. A token
        // that could not be saved is always shown: history has no copy.
        const userMovedOn =
          !this.showSendTokens || !!this.sendData.tokensBase64;
        if (!savedToHistory || !userMovedOn) {
          // historyToken first: tokens shows the view that reads it
          this.sendData.tokensBase64 = tokensBase64;
          this.sendData.historyToken = historyToken as any;
          this.sendData.tokens = sendProofs;
          this.showSendTokens = true;
        }

        if (!this.g.offline) {
          this.onTokenPaid(historyToken);
        }
      } catch (error: any) {
        console.error(error);
      }
    },
    sendTokens: async function () {
      /*
      calls send, displays token and kicks off the spendableWorker
      */
      if (this.sendingEcash) return;

      const uiStore = useUiStore();
      this.sendingEcash = true;
      uiStore.beginForegroundPayment();

      try {
        this.sendData.p2pkPubkey = this.maybeConvertNpub(
          this.sendData.p2pkPubkey
        );
        if (
          this.sendData.p2pkPubkey &&
          this.isValidPubkey(this.sendData.p2pkPubkey)
        ) {
          await this.lockTokens("foreground");
          return;
        }

        const sendAmount = Math.floor(
          this.sendData.amount * this.activeUnitCurrencyMultiplyer
        );
        const mintWallet = await this.mintWallet(
          this.activeMintUrl,
          this.activeUnit,
          false
        );
        // keep firstProofs, send scndProofs and delete them (invalidate=true)
        const { sendProofs } = await this.send(
          this.activeProofs,
          mintWallet,
          sendAmount,
          true,
          this.includeFeesInSendAmount,
          "foreground"
        );

        const tokensBase64 = this.serializeProofs(sendProofs);
        const historyAmount =
          -this.sendData.amount * this.activeUnitCurrencyMultiplyer;

        const historyToken = {
          amount: -sendAmount,
          token: tokensBase64,
          unit: this.activeUnit,
          mint: this.activeMintUrl,
          paymentRequest: this.sendData.paymentRequest,
          status: "pending",
        };
        // The proofs have already left the wallet: the token must still be
        // shown if the history write fails.
        let savedToHistory = true;
        try {
          (historyToken as any).id = await this.addPendingToken(
            historyToken as any
          );
        } catch (error: any) {
          savedToHistory = false;
          notifyApiError(
            error,
            this.$t("wallet.notifications.history_save_failed") as string
          );
        }
        // Show the token unless the user moved on during the write (closed
        // the dialog or opened another token); it is in history then. A token
        // that could not be saved is always shown: history has no copy.
        const userMovedOn =
          !this.showSendTokens || !!this.sendData.tokensBase64;
        if (!savedToHistory || !userMovedOn) {
          // historyToken first: tokens shows the view that reads it
          this.sendData.tokensBase64 = tokensBase64;
          this.sendData.historyAmount = historyAmount;
          this.sendData.historyToken = historyToken as any;
          this.sendData.tokens = sendProofs;
          this.showSendTokens = true;
        }

        if (!this.g.offline) {
          this.onTokenPaid(historyToken);
        }
      } catch (error: any) {
        console.error(error);
      } finally {
        this.sendingEcash = false;
        uiStore.endForegroundPayment();
      }
    },
    pasteToP2PKField: async function () {
      console.log("pasteToParseDialog");
      const text = await useUiStore().pasteFromClipboard();
      this.sendData.p2pkPubkey = text.trim();
    },
    shareToken: async function () {
      if (!this.webShareSupported) {
        console.log("Web Share API not supported");
        return;
      }

      const shareData = {
        text: `cashu:${this.sendData.tokensBase64}`,
      };

      try {
        await navigator.share(shareData);
        console.log("Token shared successfully");
      } catch (error: any) {
        if ((error as any).name !== "AbortError") {
          console.error("Error sharing token:", error);
        }
      }
    },
  },
});
</script>
<style scoped>
.wobble-enter-active {
  animation: wobble-keyframes 600ms ease-out;
  transform-origin: center;
  will-change: transform;
}
.wobble-leave-active {
  animation: none !important;
}
@keyframes wobble-keyframes {
  0% {
    transform: translateX(0) rotate(0deg);
  }
  15% {
    transform: translateX(-8px) rotate(-3deg);
  }
  30% {
    transform: translateX(8px) rotate(3deg);
  }
  45% {
    transform: translateX(-6px) rotate(-2deg);
  }
  60% {
    transform: translateX(6px) rotate(2deg);
  }
  75% {
    transform: translateX(-3px) rotate(-1deg);
  }
  100% {
    transform: translateX(0) rotate(0deg);
  }
}
.send-fullscreen {
  height: 100vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.floating-close-btn {
  position: absolute;
  left: 16px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 1;
}
.fixed-title-height {
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.amount-area {
  flex: 1;
  position: relative;
}
.amount-container {
  position: relative;
  display: inline-block;
  max-width: 90vw;
}
.amount-display {
  font-size: clamp(56px, 11vw, 80px);
  line-height: 1.1;
  white-space: nowrap;
  max-width: 100%;
}
.fiat-display {
  font-size: 14px;
}
.p2pk-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 3;
}
.locked-badge {
  position: absolute;
  top: -50px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2;
}
.amount-warning-badge {
  position: absolute;
  top: calc(100% - 20px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 2;
  pointer-events: none;
  font-size: 16px;
  white-space: nowrap;
}
.bottom-panel {
  margin-top: auto;
  background: var(--q-color-grey-1);
  padding-bottom: env(safe-area-inset-bottom, 0px);
}
.keypad-wrapper {
  width: 100%;
  display: flex;
  justify-content: center;
}
</style>
