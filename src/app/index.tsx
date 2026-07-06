import { useEffect, useState, useCallback, useRef } from "react";
import {
  StyleSheet,
  Text,
  View,
  Image,
  useWindowDimensions,
  Pressable,
} from "react-native";
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  useFrameOutput,
  usePhotoOutput,
} from "react-native-vision-camera";
import { Yolo } from "react-native-yolo";
import type { Detection, YoloModel } from "react-native-yolo";
import { runOnJS } from "react-native-worklets";
import { initializeCustomOcr } from "@/services/paddleOcr";

type Mode = "yolo" | "ocr";

export default function HomeScreen() {
  const device = useCameraDevice("back");
  const { hasPermission, requestPermission } = useCameraPermission();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const photoOutput = usePhotoOutput();

  const modelRef = useRef<YoloModel | null>(null);
  const ocrRef = useRef<any>(null);
  const mountedRef = useRef(true);
  const lastUpdateRef = useRef(0);
  const latestBase64Ref = useRef<string | null>(null);

  const [mode, setMode] = useState<Mode>("yolo");
  const modeRef = useRef<Mode>("yolo");

  const [detections, setDetections] = useState<Detection[]>([]);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [isActive, setIsActive] = useState(true);

  const [ocrTestText, setOcrTestText] = useState("");
  const [ocrTestRunning, setOcrTestRunning] = useState(false);
  const [ocrText, setOcrText] = useState("");
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrReady, setOcrReady] = useState(false);

  const setModeSafe = useCallback((nextMode: Mode) => {
    modeRef.current = nextMode;
    setMode(nextMode);

    if (nextMode === "ocr") {
      setDetections([]);
    } else {
      setOcrTestText("");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function initOcr() {
      try {
        console.log("Initializing OCR...");
        const service = await initializeCustomOcr();

        if (cancelled) {
          await service.destroy?.();
          return;
        }

        ocrRef.current = service;
        setOcrReady(true);
        console.log("OCR initialized:", service.isInitialized());
      } catch (error) {
        console.error("OCR init failed:", error);
      }
    }

    initOcr();

    return () => {
      cancelled = true;
      ocrRef.current?.destroy?.();
      ocrRef.current = null;
    };
  }, []);

  useEffect(() => {
    modelRef.current = Yolo.loadModel(require("@/assets/models/yolo.tflite"));

    return () => {
      modelRef.current?.close();
      modelRef.current = null;
    };
  }, []);

  const updatePreview = useCallback((b64String: string) => {
    if (!mountedRef.current || !b64String) return;

    latestBase64Ref.current = b64String;
    setPreviewUri(`data:image/jpeg;base64,${b64String}`);
  }, []);

  const processFrameOnJS = useCallback(
    (frame: any) => {
      const b64 = Yolo.frameToBase64(frame);
      updatePreview(b64);
    },
    [updatePreview],
  );

  const updateDetections = useCallback((next: Detection[]) => {
    if (!mountedRef.current) return;
    setDetections(next);
  }, []);

  const runOcrOnTestImage = useCallback(async () => {
    const service = ocrRef.current;

    if (!service || ocrTestRunning || ocrRunning) return;

    try {
      setOcrTestRunning(true);
      setOcrTestText("Reading...");

      // Change this method name if ppu-paddle-ocr uses a different one.
      const result = await service.recognize(
        "https://images.openbeautyfacts.org/images/products/890/152/600/5161/front_en.3.full.jpg",
      );

      console.log("OCR result:", result);

      const text =
        result?.text ??
        result?.data?.text ??
        result?.map?.((item: any) => item.text).join("\n") ??
        JSON.stringify(result, null, 2);

      setOcrTestText(text);
    } catch (error) {
      console.error("OCR failed:", error);
      setOcrTestText("OCR failed. Check console.");
    } finally {
      setOcrTestRunning(false);
    }
  }, [ocrTestRunning]);

  const runOcrOnCapturedPhoto = useCallback(async () => {
    const service = ocrRef.current;

    if (!service || ocrRunning || ocrTestRunning) return;

    try {
      setOcrRunning(true);
      setOcrText("Reading...");
      const photo = await photoOutput.capturePhotoToFile(
        {
          enableShutterSound: true,
        },
        {},
      );

      const response = await fetch(photo.filePath.startsWith("file://") ? photo.filePath : `file://${photo.filePath}`);
      const arrayBuffer = await response.arrayBuffer();

      const result = await service.recognize(arrayBuffer);

      const text =
        result?.text ??
        result?.data?.text ??
        result?.map?.((item: any) => item.text).join("\n") ??
        JSON.stringify(result, null, 2);

      setOcrText(text);
    } catch (error) {
      console.error("OCR failed:", error);
      setOcrText("OCR failed. Check console.");
    } finally {
      setOcrRunning(false);
    }
  }, [ocrRunning]);

  const frameOutput = useFrameOutput({
    pixelFormat: "yuv",
    dropFramesWhileBusy: true,
    onFrame(frame) {
      "worklet";

      const now = Date.now();

      if (now - lastUpdateRef.current > 300) {
        lastUpdateRef.current = now;

        // runOnJS(processFrameOnJS)(frame);

        if (modeRef.current === "yolo") {
          const model = modelRef.current;

          if (model != null) {
            const nextDetections = model.detect(frame);
            runOnJS(updateDetections)(nextDetections);
          }
        }
      }

      frame.dispose();
    },
  });

  useEffect(() => {
    mountedRef.current = true;
    setIsActive(true);

    return () => {
      mountedRef.current = false;
      setIsActive(false);
      setPreviewUri(null);
      setDetections([]);
    };
  }, []);

  useEffect(() => {
    if (!hasPermission) requestPermission();
  }, [hasPermission, requestPermission]);

  if (!hasPermission) {
    return (
      <View style={styles.center}>
        <Text>No camera permission</Text>
      </View>
    );
  }

  if (device == null) {
    return (
      <View style={styles.center}>
        <Text>No camera device found</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Camera
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={isActive}
        outputs={isActive ? [frameOutput, photoOutput] : []}
        orientationSource="device"
      />

      {mode === "yolo" && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {detections.map((d, index) => {
            const box = d.boundingBox;

            const x1 = Math.max(0, box.x1) * screenW;
            const y1 = Math.max(0, box.y1) * screenH;
            const x2 = Math.min(1, box.x2) * screenW;
            const y2 = Math.min(1, box.y2) * screenH;

            return (
              <View
                key={index}
                style={[
                  styles.box,
                  {
                    left: x1,
                    top: y1,
                    width: Math.max(1, x2 - x1),
                    height: Math.max(1, y2 - y1),
                  },
                ]}
              >
                <Text style={styles.boxText}>
                  {d.classId} {Math.round(d.score * 100)}%
                </Text>
              </View>
            );
          })}
        </View>
      )}

      <View style={styles.modeContainer}>
        <Pressable
          onPress={() => setModeSafe("yolo")}
          style={[
            styles.modeButton,
            mode === "yolo" && styles.modeButtonActive,
          ]}
        >
          <Text style={styles.modeButtonText}>YOLO</Text>
        </Pressable>

        <Pressable
          onPress={() => setModeSafe("ocr")}
          style={[styles.modeButton, mode === "ocr" && styles.modeButtonActive]}
        >
          <Text style={styles.modeButtonText}>PaddleOCR</Text>
        </Pressable>
      </View>

      {mode === "ocr" && (
        <View style={styles.ocrPanel}>
          <Pressable
            onPress={runOcrOnTestImage}
            disabled={ocrRunning || ocrTestRunning}
            style={[
              styles.ocrButton,
              (ocrRunning || ocrTestRunning) && styles.disabledButton,
            ]}
          >
            <Text style={styles.ocrButtonText}>
              {ocrTestRunning ? "Reading..." : "Run OCR on Test Image"}
            </Text>
          </Pressable>
          {!!ocrTestText && <Text style={styles.ocrText}>{ocrTestText}</Text>}
          <Pressable
            onPress={runOcrOnCapturedPhoto}
            disabled={ocrRunning || ocrTestRunning}
            style={[
              styles.ocrButton,
              (ocrRunning || ocrTestRunning) && styles.disabledButton,
            ]}
          >
            <Text style={styles.ocrButtonText}>
              {ocrRunning ? "Reading..." : "Capture & Run OCR"}
            </Text>
          </Pressable>

          {!!ocrText && <Text style={styles.ocrText}>{ocrText}</Text>}
        </View>
      )}

      <View style={styles.previewContainer}>
        <Text style={styles.previewText}>
          {mode === "yolo"
            ? `YOLO Frame Orientation Preview: ${detections.length}`
            : "PaddleOCR Preview - press Run OCR Once"}
        </Text>

        {previewUri ? (
          <Image source={{ uri: previewUri }} style={styles.previewImage} />
        ) : (
          <View style={[styles.previewImage, styles.placeholder]}>
            <Text style={styles.placeholderText}>Waiting for frame...</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "black",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  modeContainer: {
    position: "absolute",
    top: 50,
    alignSelf: "center",
    flexDirection: "row",
    backgroundColor: "rgba(0,0,0,0.75)",
    borderRadius: 14,
    padding: 6,
    zIndex: 2000,
    elevation: 2000,
  },
  modeButton: {
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 10,
  },
  modeButtonActive: {
    backgroundColor: "lime",
  },
  modeButtonText: {
    color: "white",
    fontWeight: "bold",
  },
  ocrPanel: {
    position: "absolute",
    top: 115,
    alignSelf: "center",
    width: "90%",
    backgroundColor: "rgba(0,0,0,0.75)",
    borderRadius: 12,
    padding: 10,
    zIndex: 2000,
    elevation: 2000,
  },
  ocrButton: {
    backgroundColor: "lime",
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
    marginBottom: 10,
  },
  disabledButton: {
    opacity: 0.4,
  },
  ocrButtonText: {
    color: "black",
    fontWeight: "bold",
  },
  ocrText: {
    color: "white",
    marginTop: 10,
    fontSize: 13,
  },
  previewContainer: {
    position: "absolute",
    bottom: 40,
    alignSelf: "center",
    backgroundColor: "rgba(0, 0, 0, 0.75)",
    padding: 10,
    borderRadius: 12,
    alignItems: "center",
    zIndex: 1000,
    elevation: 1000,
  },
  previewText: {
    color: "white",
    fontSize: 12,
    marginBottom: 6,
    fontWeight: "bold",
  },
  previewImage: {
    width: 160,
    height: 120,
    borderRadius: 8,
    backgroundColor: "#222",
    resizeMode: "contain",
  },
  placeholder: {
    justifyContent: "center",
    alignItems: "center",
  },
  placeholderText: {
    color: "#666",
    fontSize: 10,
  },
  box: {
    position: "absolute",
    borderWidth: 4,
    borderColor: "lime",
    backgroundColor: "rgba(0,255,0,0.1)",
    zIndex: 999,
    elevation: 999,
  },
  boxText: {
    position: "absolute",
    top: -22,
    left: 0,
    color: "black",
    backgroundColor: "lime",
    fontSize: 12,
    fontWeight: "bold",
    paddingHorizontal: 4,
  },
});
