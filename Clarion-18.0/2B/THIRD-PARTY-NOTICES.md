# Clarion Hybrid 18.0 — 2B · Third-party notices

The original Clarion application and user-supplied Payment Watch code and synthetic artefact are distributed with authorisation for this release. No blanket open-source licence for first-party code is implied. Third-party rights and licence texts are independent. The accompanying licenses directory contains the notices for this distribution.

|Component|Terms and origin|
|---|---|
|Qwen3.5-2B Q4_K_M|Apache 2.0. [Original Qwen weights](https://huggingface.co/Qwen/Qwen3.5-2B) converted to [GGUF by bartowski](https://huggingface.co/bartowski/Qwen_Qwen3.5-2B-GGUF/blob/7d26695454df6de5fbcce2e58681e62dae06ce43/Qwen_Qwen3.5-2B-Q4_K_M.gguf). The packaged quantization is unchanged. Full text in Qwen-2B.txt.|
|llama.cpp and ggml|MIT, the ggml authors. Windows x64 CPU build b13171 at 88405c1af. Runtime and upstream notices included. JSON for Modern C++, cpp-httplib, bundled UI components and hashing libraries retain MIT, BSD, Unlicense or public-domain notices as identified by the corresponding files.|
|LLVM OpenMP|Apache 2.0 with LLVM exceptions, see LICENSE-LLVM-OpenMP.|
|PDF.js|Apache 2.0. Unmodified distribution assets. Additional notices under browser for Adobe CMaps, Foxit fonts, Liberation fonts under SIL OFL, JPEG 2000, JBIG2 and qcms components. QuickJS and its Emscripten wrapper have MIT-style licences.|
|Tesseract.js, Tesseract core, engine and English OCR data|Apache 2.0. Leptonica's permissive notice is included. Worker and browser bundle notices include buffer, ieee754, base64-js, regenerator and zlib.js.|
|Developer tools|Node, Playwright, Chrome, Python, Windows and .NET are not redistributed as part of the application.|

Model SHA-256 `57a1085840f497d764a7fc5d346922dbde961efb54cc792ea81d694fd846a1d8`. The model and binary runtime ship in the portable download only. This software is provided without a warranty of financial correctness. Retain the notices with any permitted redistribution.

## Upstream references

- [English-OCR.txt](https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main/LICENSE)
- [Leptonica.txt](https://raw.githubusercontent.com/DanBloomberg/leptonica/master/leptonica-license.txt)
- [Qwen-2B.txt](https://huggingface.co/Qwen/Qwen3.5-2B/resolve/main/LICENSE)
- [Tesseract-engine.txt](https://raw.githubusercontent.com/tesseract-ocr/tesseract/main/LICENSE)
- [base64-js.txt](https://raw.githubusercontent.com/beatgammit/base64-js/master/LICENSE)
- [buffer.txt](https://raw.githubusercontent.com/feross/buffer/master/LICENSE)
- [ieee754.txt](https://raw.githubusercontent.com/feross/ieee754/master/LICENSE)
- [llama-cpp.txt](https://raw.githubusercontent.com/ggml-org/llama.cpp/88405c1afe4557e6e90e078650d94d61a3a568aa/LICENSE)
- [llama-licenses-LICENSE-jsonhpp.txt](https://raw.githubusercontent.com/ggml-org/llama.cpp/88405c1afe4557e6e90e078650d94d61a3a568aa/licenses/LICENSE-jsonhpp)
- [llama-ui-apps-chat-LICENSE.txt](https://raw.githubusercontent.com/ggml-org/llama.cpp/88405c1afe4557e6e90e078650d94d61a3a568aa/ui/apps/chat/LICENSE)
- [llama-ui-apps-chat-alias-LICENSE.txt](https://raw.githubusercontent.com/ggml-org/llama.cpp/88405c1afe4557e6e90e078650d94d61a3a568aa/ui/apps/chat/alias/LICENSE)
- [llama-ui-apps-chat-src-lib-vendors-big-integer-LICENSE.txt](https://raw.githubusercontent.com/ggml-org/llama.cpp/88405c1afe4557e6e90e078650d94d61a3a568aa/ui/apps/chat/src/lib/vendors/big-integer/LICENSE)
- [llama-ui-apps-chat-src-lib-vendors-nerdamer-prime-LICENSE.txt](https://raw.githubusercontent.com/ggml-org/llama.cpp/88405c1afe4557e6e90e078650d94d61a3a568aa/ui/apps/chat/src/lib/vendors/nerdamer-prime/LICENSE)
- [llama-vendor-cpp-httplib-LICENSE.txt](https://raw.githubusercontent.com/ggml-org/llama.cpp/88405c1afe4557e6e90e078650d94d61a3a568aa/vendor/cpp-httplib/LICENSE)
- [llama-vendor-hash-rotate-bits-LICENSE.md.txt](https://raw.githubusercontent.com/ggml-org/llama.cpp/88405c1afe4557e6e90e078650d94d61a3a568aa/vendor/hash/rotate-bits/LICENSE.md)
- [llama-vendor-hash-sha256-LICENSE.txt](https://raw.githubusercontent.com/ggml-org/llama.cpp/88405c1afe4557e6e90e078650d94d61a3a568aa/vendor/hash/sha256/LICENSE)
- [llama-vendor-hash-xxhash-LICENSE.txt](https://raw.githubusercontent.com/ggml-org/llama.cpp/88405c1afe4557e6e90e078650d94d61a3a568aa/vendor/hash/xxhash/LICENSE)
- [pdfjs.txt](https://raw.githubusercontent.com/mozilla/pdf.js/master/LICENSE)
- [quickjs-emscripten.txt](https://raw.githubusercontent.com/justjake/quickjs-emscripten/main/LICENSE)
- [quickjs.txt](https://raw.githubusercontent.com/bellard/quickjs/master/LICENSE)
- [regenerator.txt](https://raw.githubusercontent.com/facebook/regenerator/main/LICENSE)
- [tesseract-core.txt](https://raw.githubusercontent.com/naptha/tesseract.js-core/master/LICENSE)
- [tesseract-js.txt](https://raw.githubusercontent.com/naptha/tesseract.js/master/LICENSE.md)
- [zlib-js.txt](https://raw.githubusercontent.com/imaya/zlib.js/master/LICENSE)
