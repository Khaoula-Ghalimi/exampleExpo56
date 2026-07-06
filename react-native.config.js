module.exports = {
  dependencies: {
    "onnxruntime-react-native": {
      root: "./node_modules/onnxruntime-react-native",
      platforms: {
        android: {
          sourceDir: "./android",
          packageImportPath:
            "import ai.onnxruntime.reactnative.OnnxruntimePackage;",
          packageInstance: "new OnnxruntimePackage()",
        },
        ios: {
          podspecPath:
            "./node_modules/onnxruntime-react-native/onnxruntime-react-native.podspec",
        },
      },
    },
  },
};
