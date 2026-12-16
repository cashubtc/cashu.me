<script lang="ts">
import QrScanner, {
  CameraNotFoundError,
  CameraPermissionError,
  type ScanResult,
} from "@agicash/qr-scanner";
import { URDecoder } from "@gandlaf21/bc-ur";
import workerUrl from "virtual:qr-scanner-worker-url";
import zxingReaderWasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";
import { useCameraStore } from "src/stores/camera";
import { mapActions, mapState } from "pinia";
import { useUiStore } from "src/stores/ui";

// Keep the worker message cloneable when Vue makes the scanner instance reactive.
const decoderOptions = Object.freeze({
  tryHarder: true,
  wasmUrl: new URL(zxingReaderWasmUrl, document.baseURI).href,
});
QrScanner.setWorkerUrl(workerUrl);
QrScanner.configureWasm({
  locateFile: () => zxingReaderWasmUrl,
});

export default {
  emits: ["decode"],
  data(): {
    qrScanner: QrScanner | null;
    urDecoder: URDecoder | null;
    urDecoderProgress: number;
    cameraErrorKey: string | null;
  } {
    return {
      qrScanner: null,
      urDecoder: null,
      urDecoderProgress: 0,
      cameraErrorKey: null,
    };
  },
  mounted() {
    this.qrScanner = new QrScanner(
      this.$refs.cameraEl as HTMLVideoElement,
      (result: ScanResult) => {
        this.handleResult(result);
      },
      {
        decoderOptions,
        calculateScanRegion: (video) => ({
          x: 0,
          y: 0,
          width: video.videoWidth,
          height: video.videoHeight,
        }),
        highlightCodeOutline: true,
        onDecodeError: () => {},
      }
    );
    this.qrScanner.start().catch((error: unknown) => {
      console.error("Could not start QR scanner:", error);
      if (error instanceof CameraPermissionError) {
        this.cameraErrorKey = "QrcodeReader.errors.camera_permission";
      } else if (error instanceof CameraNotFoundError) {
        this.cameraErrorKey = "QrcodeReader.errors.camera_not_found";
      } else {
        this.cameraErrorKey = "QrcodeReader.errors.camera_unavailable";
      }
    });
    this.urDecoder = new URDecoder();
  },
  computed: {
    ...mapState(useCameraStore, ["camera", "hasCamera"]),
    canPasteFromClipboard: function () {
      return (
        window.isSecureContext &&
        navigator.clipboard &&
        navigator.clipboard.readText
      );
    },
  },
  methods: {
    ...mapActions(useCameraStore, ["closeCamera", "showCamera"]),
    handleResult(result: ScanResult) {
      // if this is a multipart-qr code, do not yet emit
      if (result.data.toLowerCase().startsWith("ur:")) {
        this.urDecoder?.receivePart(result.data);
        this.urDecoderProgress =
          this.urDecoder?.estimatedPercentComplete() || 0;
        if (this.urDecoder?.isComplete() && this.urDecoder?.isSuccess()) {
          const ur = this.urDecoder?.resultUR();
          const decoded = ur.decodeCBOR();
          let text;
          if (typeof decoded === "string") {
            text = decoded;
          } else {
            // Buffer or Uint8Array
            text = new TextDecoder().decode(decoded);
          }
          this.$emit("decode", text);
          this.qrScanner?.stop();
          this.urDecoderProgress = 0;
        }
      } else {
        this.$emit("decode", result.data);
        this.qrScanner?.stop();
      }
    },
    pasteToParseDialog: async function () {
      const text = await useUiStore().pasteFromClipboard();
      if (text) {
        this.$emit("decode", text);
      }
    },
  },
  unmounted() {
    this.qrScanner?.destroy();
  },
};
</script>
<template>
  <q-card>
    <div class="text-center">
      <!-- v-show, not v-if: the scanner needs the video element on mount -->
      <div v-show="!cameraErrorKey">
        <video ref="cameraEl" style="width: 100%"></video>
      </div>
      <div v-if="cameraErrorKey" class="q-pa-md text-body2">
        {{ $t(cameraErrorKey) }}
      </div>
      <div>
        <div class="row q-justify-center">
          <q-linear-progress
            rounded
            size="30px"
            v-if="urDecoderProgress > 0"
            :value="urDecoderProgress"
            :indeterminate="urDecoderProgress === 0"
            class="q-mt-none"
            color="secondary"
          >
            <div class="absolute-full flex flex-center">
              <q-badge
                color="white"
                text-color="secondary"
                style="font-size: 1rem; padding: 5px"
                class="text-weight-bold"
                :label="
                  $t('QrcodeReader.progress.text', {
                    percentage: $t('QrcodeReader.progress.percentage', {
                      percentage: Math.round(urDecoderProgress * 100),
                    }),
                    addon:
                      urDecoderProgress > 0.9
                        ? $t('QrcodeReader.progress.keep_scanning_text')
                        : '',
                  })
                "
              />
            </div>
          </q-linear-progress>
        </div>
      </div>
    </div>
    <div class="row q-my-sm">
      <q-btn
        unelevated
        v-if="canPasteFromClipboard"
        @click="pasteToParseDialog"
      >
        <q-icon name="content_paste" class="q-mr-sm" />
        {{ $t("QrcodeReader.actions.paste.label") }}</q-btn
      >
      <q-btn @click="closeCamera" flat color="grey" class="q-ml-auto">{{
        $t("QrcodeReader.actions.close.label")
      }}</q-btn>
    </div>
  </q-card>
</template>
