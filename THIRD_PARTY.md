# Components in the Windows previews

DocPack's own code is distributed under the MIT license. Included components retain their respective licenses.

- Python's embedded Windows distribution includes its license in the runtime directory. Python packages include their distribution metadata and notices alongside the modules.
- English and Hindi recognition data comes from [tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast). The glyphless font is from [Tesseract](https://github.com/tesseract-ocr/tesseract). See docpack/tessdata/LICENSE.
- [Pandoc](https://github.com/jgm/pandoc) runs as a separate executable distributed by [pypandoc_binary](https://pypi.org/project/pypandoc-binary/1.17/). See runtime/pypandoc/files/COPYRIGHT.txt for its GPL terms and credits.
- The Complete edition includes [Node.js](https://github.com/nodejs/node/tree/v26.13.1) with its license and [LibreOffice WebAssembly](https://github.com/matbeedotcom/libreoffice-document-converter) via @matbee/libreoffice-converter 2.7.2 (MPL 2.0). See docpack/office/package-lock.json for exact versions and package digests.
- The interface uses [AadityaBudakoti/react](https://github.com/AadityaBudakoti/react). The source checkout records its revision under ui/vendor/lib/SOURCE_COMMIT and other dependencies in ui/package-lock.json.
