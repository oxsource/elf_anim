ELF 漫游指南 · ELF 规范文档附件
================================

本目录存放官方发布的 ELF 规范 PDF（或官方仓库构建快照），用于离线参考。
规范内容以官方在线版本为准；本项目仅做镜像归档，未修改 PDF 内容。

1) system-v-abi-gabi4.1.pdf
   System V Application Binary Interface — gABI 4.1 (2013-06-10)
   来源：https://refspecs.linuxfoundation.org/elf/gabi41.pdf
   在线目录：https://refspecs.linuxfoundation.org/elf/gabi4+/contents.html
   大小：845,798 bytes
   SHA-256：1118c6b7466fe2c781d569d2c3f6d409c44cba5a46cfee4d20673a671ac9727f

2) x86-64-psabi.pdf
   System V ABI — AMD64 Architecture Processor Supplement（x86-64 psABI，master 构建快照）
   来源：https://gitlab.com/x86-psABIs/x86-64-ABI
   构建产物：https://gitlab.com/api/v4/projects/x86-psABIs%2Fx86-64-ABI/jobs/artifacts/master/raw/x86-64-ABI/abi.pdf?job=build
   下载日期：2026-12-25
   说明：master 仍在修订，最新版请以官方仓库/在线文档为准。
   大小：510,003 bytes
   SHA-256：19f346cc723dbeb6ad80494614291f4e85aba3caca48dcfd537d33f82af6d6ac

3) elf-1.2.pdf
   Tool Interface Standard (TIS) Executable and Linking Format (ELF) Specification, Version 1.2 (1995)
   来源：https://refspecs.linuxfoundation.org/elf/elf.pdf
   说明：历史基础文档，条目与 gABI 4.1 有差异；学习本项目时优先使用 gABI 4.1 与 x86-64 psABI。
   大小：345,215 bytes
   SHA-256：422b6c64e91410fa83008aa2565532c9b523dfa33da8f56b4e2556a576b3ef18

另见项目《示例工程包》public/downloads/elf-anim-samples.zip。
