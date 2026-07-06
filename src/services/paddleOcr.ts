import { Asset } from 'expo-asset';
import { PaddleOcrService } from 'ppu-paddle-ocr/mobile';

export const initializeCustomOcr = async () => {
  // 1. Resolve asset references
  const detAsset = Asset.fromModule(require('../../assets/ocr/inference_det.onnx'));
  const recAsset = Asset.fromModule(require('../../assets/ocr/inference_rec.onnx'));
  const dictAsset = Asset.fromModule(require('../../assets/ocr/dict.txt'));

  // 2. Download/cache them to local device storage paths
  await Promise.all([detAsset.downloadAsync(), recAsset.downloadAsync(), dictAsset.downloadAsync()]);

  console.log(PaddleOcrService)

  // 3. Pass local file paths to the service
  const service = new PaddleOcrService();
  await service.changeDetectionModel(detAsset.localUri!);
  await service.changeRecognitionModel(recAsset.localUri!);
  await service.changeTextDictionary(dictAsset.localUri!);
  await service.initialize();

  return service;
};
