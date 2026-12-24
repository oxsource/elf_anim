	.file	"pipeline.c"
	.intel_syntax noprefix
	.text
.Ltext0:
	.cfi_sections	.debug_frame
	.file 0 "." "public/samples/src/pipeline/pipeline.c"
	.p2align 4
	.globl	compute
	.type	compute, @function
compute:
.LVL0:
.LFB1:
	.file 1 "public/samples/src/pipeline/pipeline.c"
	.loc 1 24 1 view -0
	.cfi_startproc
	.loc 1 24 1 is_stmt 0 view .LVU1
	endbr64
	.loc 1 25 5 is_stmt 1 view .LVU2
.LVL1:
.LBB12:
.LBI12:
	.loc 1 18 12 view .LVU3
.LBB13:
	.loc 1 20 5 view .LVU4
	.loc 1 20 5 is_stmt 0 view .LVU5
.LBE13:
.LBE12:
.LBB15:
.LBI15:
	.loc 1 18 12 is_stmt 1 view .LVU6
.LBB16:
	.loc 1 20 5 view .LVU7
.LBE16:
.LBE15:
	.loc 1 26 5 view .LVU8
	.loc 1 25 29 is_stmt 0 discriminator 1 view .LVU9
	mov	rax, rdi
.LBB18:
.LBB14:
	.loc 1 20 26 view .LVU10
	lea	edx, [rdi+5+rdi*2]
.LBE14:
.LBE18:
	.loc 1 25 29 discriminator 1 view .LVU11
	sar	rax, 32
.LBB19:
.LBB17:
	.loc 1 20 26 view .LVU12
	lea	eax, [rax+5+rax*2]
.LBE17:
.LBE19:
	.loc 1 25 9 discriminator 2 view .LVU13
	add	eax, edx
	.loc 1 26 16 view .LVU14
	add	eax, DWORD PTR global_seed[rip]
	.loc 1 27 1 view .LVU15
	ret
	.cfi_endproc
.LFE1:
	.size	compute, .-compute
	.section	.text.startup,"ax",@progbits
	.p2align 4
	.globl	main
	.type	main, @function
main:
.LFB2:
	.loc 1 30 1 is_stmt 1 view -0
	.cfi_startproc
	endbr64
	.loc 1 31 5 view .LVU17
.LVL2:
	.loc 1 32 5 view .LVU18
.LBB20:
.LBI20:
	.loc 1 23 5 view .LVU19
.LBB21:
	.loc 1 25 5 view .LVU20
	.loc 1 26 5 view .LVU21
	.loc 1 26 5 is_stmt 0 view .LVU22
.LBE21:
.LBE20:
	.loc 1 34 5 is_stmt 1 view .LVU23
.LBB23:
.LBB22:
	.loc 1 26 16 is_stmt 0 view .LVU24
	mov	eax, DWORD PTR global_seed[rip]
	add	eax, 28
.LVL3:
	.loc 1 26 16 view .LVU25
.LBE22:
.LBE23:
	.loc 1 35 1 view .LVU26
	ret
	.cfi_endproc
.LFE2:
	.size	main, .-main
	.globl	global_seed
	.data
	.align 4
	.type	global_seed, @object
	.size	global_seed, 4
global_seed:
	.long	7
	.text
.Letext0:
	.section	.debug_info,"",@progbits
.Ldebug_info0:
	.long	0x1cd
	.value	0x5
	.byte	0x1
	.byte	0x8
	.long	.Ldebug_abbrev0
	.uleb128 0x6
	.long	.LASF7
	.byte	0x1d
	.long	.LASF0
	.long	.LASF1
	.long	.LLRL8
	.quad	0
	.long	.Ldebug_line0
	.uleb128 0x7
	.byte	0x8
	.byte	0x1
	.byte	0x4
	.byte	0x9
	.long	0x46
	.uleb128 0x1
	.string	"x"
	.byte	0x5
	.long	0x46
	.byte	0
	.uleb128 0x1
	.string	"y"
	.byte	0x6
	.long	0x46
	.byte	0x4
	.byte	0
	.uleb128 0x8
	.byte	0x4
	.byte	0x5
	.string	"int"
	.uleb128 0x9
	.long	.LASF8
	.byte	0x1
	.byte	0x7
	.byte	0x3
	.long	0x2a
	.uleb128 0xa
	.long	0x7c
	.long	0x69
	.uleb128 0xb
	.long	0x6e
	.byte	0xd
	.byte	0
	.uleb128 0x2
	.long	0x59
	.uleb128 0x3
	.byte	0x8
	.byte	0x7
	.long	.LASF2
	.uleb128 0x3
	.byte	0x1
	.byte	0x6
	.long	.LASF3
	.uleb128 0x2
	.long	0x75
	.uleb128 0xc
	.long	.LASF9
	.byte	0x1
	.byte	0xf
	.byte	0x13
	.long	0x69
	.long	.LASF10
	.uleb128 0xd
	.long	.LASF4
	.byte	0x1
	.byte	0x10
	.byte	0x5
	.long	0x46
	.uleb128 0x9
	.byte	0x3
	.quad	global_seed
	.uleb128 0xe
	.long	.LASF11
	.byte	0x1
	.byte	0x1d
	.byte	0x5
	.long	0x46
	.quad	.LFB2
	.quad	.LFE2-.LFB2
	.uleb128 0x1
	.byte	0x9c
	.long	0x125
	.uleb128 0xf
	.string	"p"
	.byte	0x1
	.byte	0x1f
	.byte	0xb
	.long	0x4d
	.long	.LLST3
	.long	.LVUS3
	.uleb128 0x10
	.long	.LASF5
	.byte	0x1
	.byte	0x20
	.byte	0x9
	.long	0x46
	.long	.LLST4
	.long	.LVUS4
	.uleb128 0x4
	.long	0x125
	.quad	.LBI20
	.byte	.LVU19
	.long	.LLRL5
	.byte	0x20
	.byte	0x12
	.uleb128 0x5
	.long	0x136
	.long	.LLST6
	.long	.LVUS6
	.uleb128 0x11
	.long	.LLRL5
	.uleb128 0x12
	.long	0x140
	.long	.LLST7
	.long	.LVUS7
	.byte	0
	.byte	0
	.byte	0
	.uleb128 0x13
	.long	.LASF12
	.byte	0x1
	.byte	0x17
	.byte	0x5
	.long	0x46
	.byte	0x1
	.long	0x14d
	.uleb128 0x14
	.string	"p"
	.byte	0x1
	.byte	0x17
	.byte	0x13
	.long	0x4d
	.uleb128 0x15
	.string	"sum"
	.byte	0x1
	.byte	0x19
	.byte	0x9
	.long	0x46
	.byte	0
	.uleb128 0x16
	.long	.LASF13
	.byte	0x1
	.byte	0x12
	.byte	0xc
	.long	0x46
	.byte	0x1
	.long	0x16b
	.uleb128 0x17
	.long	.LASF6
	.byte	0x1
	.byte	0x12
	.byte	0x17
	.long	0x46
	.byte	0
	.uleb128 0x18
	.long	0x125
	.quad	.LFB1
	.quad	.LFE1-.LFB1
	.uleb128 0x1
	.byte	0x9c
	.uleb128 0x19
	.long	0x136
	.uleb128 0x1
	.byte	0x55
	.uleb128 0x1a
	.long	0x140
	.uleb128 0x1b
	.long	0x14d
	.quad	.LBI12
	.byte	.LVU3
	.long	.LLRL0
	.byte	0x1
	.byte	0x19
	.byte	0xf
	.long	0x1b5
	.uleb128 0x5
	.long	0x15e
	.long	.LLST1
	.long	.LVUS1
	.byte	0
	.uleb128 0x4
	.long	0x14d
	.quad	.LBI15
	.byte	.LVU6
	.long	.LLRL2
	.byte	0x19
	.byte	0x1d
	.uleb128 0x1c
	.long	0x15e
	.byte	0
	.byte	0
	.byte	0
	.section	.debug_abbrev,"",@progbits
.Ldebug_abbrev0:
	.uleb128 0x1
	.uleb128 0xd
	.byte	0
	.uleb128 0x3
	.uleb128 0x8
	.uleb128 0x3a
	.uleb128 0x21
	.sleb128 1
	.uleb128 0x3b
	.uleb128 0xb
	.uleb128 0x39
	.uleb128 0x21
	.sleb128 9
	.uleb128 0x49
	.uleb128 0x13
	.uleb128 0x38
	.uleb128 0xb
	.byte	0
	.byte	0
	.uleb128 0x2
	.uleb128 0x26
	.byte	0
	.uleb128 0x49
	.uleb128 0x13
	.byte	0
	.byte	0
	.uleb128 0x3
	.uleb128 0x24
	.byte	0
	.uleb128 0xb
	.uleb128 0xb
	.uleb128 0x3e
	.uleb128 0xb
	.uleb128 0x3
	.uleb128 0xe
	.byte	0
	.byte	0
	.uleb128 0x4
	.uleb128 0x1d
	.byte	0x1
	.uleb128 0x31
	.uleb128 0x13
	.uleb128 0x52
	.uleb128 0x1
	.uleb128 0x2138
	.uleb128 0xb
	.uleb128 0x55
	.uleb128 0x17
	.uleb128 0x58
	.uleb128 0x21
	.sleb128 1
	.uleb128 0x59
	.uleb128 0xb
	.uleb128 0x57
	.uleb128 0xb
	.byte	0
	.byte	0
	.uleb128 0x5
	.uleb128 0x5
	.byte	0
	.uleb128 0x31
	.uleb128 0x13
	.uleb128 0x2
	.uleb128 0x17
	.uleb128 0x2137
	.uleb128 0x17
	.byte	0
	.byte	0
	.uleb128 0x6
	.uleb128 0x11
	.byte	0x1
	.uleb128 0x25
	.uleb128 0xe
	.uleb128 0x13
	.uleb128 0xb
	.uleb128 0x3
	.uleb128 0x1f
	.uleb128 0x1b
	.uleb128 0x1f
	.uleb128 0x55
	.uleb128 0x17
	.uleb128 0x11
	.uleb128 0x1
	.uleb128 0x10
	.uleb128 0x17
	.byte	0
	.byte	0
	.uleb128 0x7
	.uleb128 0x13
	.byte	0x1
	.uleb128 0xb
	.uleb128 0xb
	.uleb128 0x3a
	.uleb128 0xb
	.uleb128 0x3b
	.uleb128 0xb
	.uleb128 0x39
	.uleb128 0xb
	.uleb128 0x1
	.uleb128 0x13
	.byte	0
	.byte	0
	.uleb128 0x8
	.uleb128 0x24
	.byte	0
	.uleb128 0xb
	.uleb128 0xb
	.uleb128 0x3e
	.uleb128 0xb
	.uleb128 0x3
	.uleb128 0x8
	.byte	0
	.byte	0
	.uleb128 0x9
	.uleb128 0x16
	.byte	0
	.uleb128 0x3
	.uleb128 0xe
	.uleb128 0x3a
	.uleb128 0xb
	.uleb128 0x3b
	.uleb128 0xb
	.uleb128 0x39
	.uleb128 0xb
	.uleb128 0x49
	.uleb128 0x13
	.byte	0
	.byte	0
	.uleb128 0xa
	.uleb128 0x1
	.byte	0x1
	.uleb128 0x49
	.uleb128 0x13
	.uleb128 0x1
	.uleb128 0x13
	.byte	0
	.byte	0
	.uleb128 0xb
	.uleb128 0x21
	.byte	0
	.uleb128 0x49
	.uleb128 0x13
	.uleb128 0x2f
	.uleb128 0xb
	.byte	0
	.byte	0
	.uleb128 0xc
	.uleb128 0x34
	.byte	0
	.uleb128 0x3
	.uleb128 0xe
	.uleb128 0x3a
	.uleb128 0xb
	.uleb128 0x3b
	.uleb128 0xb
	.uleb128 0x39
	.uleb128 0xb
	.uleb128 0x49
	.uleb128 0x13
	.uleb128 0x1c
	.uleb128 0xe
	.byte	0
	.byte	0
	.uleb128 0xd
	.uleb128 0x34
	.byte	0
	.uleb128 0x3
	.uleb128 0xe
	.uleb128 0x3a
	.uleb128 0xb
	.uleb128 0x3b
	.uleb128 0xb
	.uleb128 0x39
	.uleb128 0xb
	.uleb128 0x49
	.uleb128 0x13
	.uleb128 0x3f
	.uleb128 0x19
	.uleb128 0x2
	.uleb128 0x18
	.byte	0
	.byte	0
	.uleb128 0xe
	.uleb128 0x2e
	.byte	0x1
	.uleb128 0x3f
	.uleb128 0x19
	.uleb128 0x3
	.uleb128 0xe
	.uleb128 0x3a
	.uleb128 0xb
	.uleb128 0x3b
	.uleb128 0xb
	.uleb128 0x39
	.uleb128 0xb
	.uleb128 0x27
	.uleb128 0x19
	.uleb128 0x49
	.uleb128 0x13
	.uleb128 0x11
	.uleb128 0x1
	.uleb128 0x12
	.uleb128 0x7
	.uleb128 0x40
	.uleb128 0x18
	.uleb128 0x7a
	.uleb128 0x19
	.uleb128 0x1
	.uleb128 0x13
	.byte	0
	.byte	0
	.uleb128 0xf
	.uleb128 0x34
	.byte	0
	.uleb128 0x3
	.uleb128 0x8
	.uleb128 0x3a
	.uleb128 0xb
	.uleb128 0x3b
	.uleb128 0xb
	.uleb128 0x39
	.uleb128 0xb
	.uleb128 0x49
	.uleb128 0x13
	.uleb128 0x2
	.uleb128 0x17
	.uleb128 0x2137
	.uleb128 0x17
	.byte	0
	.byte	0
	.uleb128 0x10
	.uleb128 0x34
	.byte	0
	.uleb128 0x3
	.uleb128 0xe
	.uleb128 0x3a
	.uleb128 0xb
	.uleb128 0x3b
	.uleb128 0xb
	.uleb128 0x39
	.uleb128 0xb
	.uleb128 0x49
	.uleb128 0x13
	.uleb128 0x2
	.uleb128 0x17
	.uleb128 0x2137
	.uleb128 0x17
	.byte	0
	.byte	0
	.uleb128 0x11
	.uleb128 0xb
	.byte	0x1
	.uleb128 0x55
	.uleb128 0x17
	.byte	0
	.byte	0
	.uleb128 0x12
	.uleb128 0x34
	.byte	0
	.uleb128 0x31
	.uleb128 0x13
	.uleb128 0x2
	.uleb128 0x17
	.uleb128 0x2137
	.uleb128 0x17
	.byte	0
	.byte	0
	.uleb128 0x13
	.uleb128 0x2e
	.byte	0x1
	.uleb128 0x3f
	.uleb128 0x19
	.uleb128 0x3
	.uleb128 0xe
	.uleb128 0x3a
	.uleb128 0xb
	.uleb128 0x3b
	.uleb128 0xb
	.uleb128 0x39
	.uleb128 0xb
	.uleb128 0x27
	.uleb128 0x19
	.uleb128 0x49
	.uleb128 0x13
	.uleb128 0x20
	.uleb128 0xb
	.uleb128 0x1
	.uleb128 0x13
	.byte	0
	.byte	0
	.uleb128 0x14
	.uleb128 0x5
	.byte	0
	.uleb128 0x3
	.uleb128 0x8
	.uleb128 0x3a
	.uleb128 0xb
	.uleb128 0x3b
	.uleb128 0xb
	.uleb128 0x39
	.uleb128 0xb
	.uleb128 0x49
	.uleb128 0x13
	.byte	0
	.byte	0
	.uleb128 0x15
	.uleb128 0x34
	.byte	0
	.uleb128 0x3
	.uleb128 0x8
	.uleb128 0x3a
	.uleb128 0xb
	.uleb128 0x3b
	.uleb128 0xb
	.uleb128 0x39
	.uleb128 0xb
	.uleb128 0x49
	.uleb128 0x13
	.byte	0
	.byte	0
	.uleb128 0x16
	.uleb128 0x2e
	.byte	0x1
	.uleb128 0x3
	.uleb128 0xe
	.uleb128 0x3a
	.uleb128 0xb
	.uleb128 0x3b
	.uleb128 0xb
	.uleb128 0x39
	.uleb128 0xb
	.uleb128 0x27
	.uleb128 0x19
	.uleb128 0x49
	.uleb128 0x13
	.uleb128 0x20
	.uleb128 0xb
	.uleb128 0x1
	.uleb128 0x13
	.byte	0
	.byte	0
	.uleb128 0x17
	.uleb128 0x5
	.byte	0
	.uleb128 0x3
	.uleb128 0xe
	.uleb128 0x3a
	.uleb128 0xb
	.uleb128 0x3b
	.uleb128 0xb
	.uleb128 0x39
	.uleb128 0xb
	.uleb128 0x49
	.uleb128 0x13
	.byte	0
	.byte	0
	.uleb128 0x18
	.uleb128 0x2e
	.byte	0x1
	.uleb128 0x31
	.uleb128 0x13
	.uleb128 0x11
	.uleb128 0x1
	.uleb128 0x12
	.uleb128 0x7
	.uleb128 0x40
	.uleb128 0x18
	.uleb128 0x7a
	.uleb128 0x19
	.byte	0
	.byte	0
	.uleb128 0x19
	.uleb128 0x5
	.byte	0
	.uleb128 0x31
	.uleb128 0x13
	.uleb128 0x2
	.uleb128 0x18
	.byte	0
	.byte	0
	.uleb128 0x1a
	.uleb128 0x34
	.byte	0
	.uleb128 0x31
	.uleb128 0x13
	.byte	0
	.byte	0
	.uleb128 0x1b
	.uleb128 0x1d
	.byte	0x1
	.uleb128 0x31
	.uleb128 0x13
	.uleb128 0x52
	.uleb128 0x1
	.uleb128 0x2138
	.uleb128 0xb
	.uleb128 0x55
	.uleb128 0x17
	.uleb128 0x58
	.uleb128 0xb
	.uleb128 0x59
	.uleb128 0xb
	.uleb128 0x57
	.uleb128 0xb
	.uleb128 0x1
	.uleb128 0x13
	.byte	0
	.byte	0
	.uleb128 0x1c
	.uleb128 0x5
	.byte	0
	.uleb128 0x31
	.uleb128 0x13
	.byte	0
	.byte	0
	.byte	0
	.section	.debug_loclists,"",@progbits
	.long	.Ldebug_loc3-.Ldebug_loc2
.Ldebug_loc2:
	.value	0x5
	.byte	0x8
	.byte	0
	.long	0
.Ldebug_loc0:
.LVUS3:
	.uleb128 .LVU18
	.uleb128 .LVU24
.LLST3:
	.byte	0x8
	.quad	.LVL2
	.uleb128 .LVL2-.LVL2
	.uleb128 0x8
	.byte	0x32
	.byte	0x9f
	.byte	0x93
	.uleb128 0x4
	.byte	0x34
	.byte	0x9f
	.byte	0x93
	.uleb128 0x4
	.byte	0
.LVUS4:
	.uleb128 .LVU22
	.uleb128 .LVU25
	.uleb128 .LVU25
	.uleb128 0
.LLST4:
	.byte	0x6
	.quad	.LVL2
	.byte	0x4
	.uleb128 .LVL2-.LVL2
	.uleb128 .LVL3-.LVL2
	.uleb128 0xe
	.byte	0x3
	.quad	global_seed
	.byte	0x94
	.byte	0x4
	.byte	0x23
	.uleb128 0x1c
	.byte	0x9f
	.byte	0x4
	.uleb128 .LVL3-.LVL2
	.uleb128 .LFE2-.LVL2
	.uleb128 0x1
	.byte	0x50
	.byte	0
.LVUS6:
	.uleb128 .LVU19
	.uleb128 .LVU22
.LLST6:
	.byte	0x8
	.quad	.LVL2
	.uleb128 .LVL2-.LVL2
	.uleb128 0x8
	.byte	0x32
	.byte	0x9f
	.byte	0x93
	.uleb128 0x4
	.byte	0x34
	.byte	0x9f
	.byte	0x93
	.uleb128 0x4
	.byte	0
.LVUS7:
	.uleb128 .LVU21
	.uleb128 .LVU22
.LLST7:
	.byte	0x8
	.quad	.LVL2
	.uleb128 .LVL2-.LVL2
	.uleb128 0x2
	.byte	0x4c
	.byte	0x9f
	.byte	0
.LVUS1:
	.uleb128 .LVU3
	.uleb128 .LVU5
.LLST1:
	.byte	0x8
	.quad	.LVL1
	.uleb128 .LVL1-.LVL1
	.uleb128 0x1
	.byte	0x55
	.byte	0
.Ldebug_loc3:
	.section	.debug_aranges,"",@progbits
	.long	0x3c
	.value	0x2
	.long	.Ldebug_info0
	.byte	0x8
	.byte	0
	.value	0
	.value	0
	.quad	.Ltext0
	.quad	.Letext0-.Ltext0
	.quad	.LFB2
	.quad	.LFE2-.LFB2
	.quad	0
	.quad	0
	.section	.debug_rnglists,"",@progbits
.Ldebug_ranges0:
	.long	.Ldebug_ranges3-.Ldebug_ranges2
.Ldebug_ranges2:
	.value	0x5
	.byte	0x8
	.byte	0
	.long	0
.LLRL0:
	.byte	0x5
	.quad	.LBB12
	.byte	0x4
	.uleb128 .LBB12-.LBB12
	.uleb128 .LBE12-.LBB12
	.byte	0x4
	.uleb128 .LBB18-.LBB12
	.uleb128 .LBE18-.LBB12
	.byte	0
.LLRL2:
	.byte	0x5
	.quad	.LBB15
	.byte	0x4
	.uleb128 .LBB15-.LBB15
	.uleb128 .LBE15-.LBB15
	.byte	0x4
	.uleb128 .LBB19-.LBB15
	.uleb128 .LBE19-.LBB15
	.byte	0
.LLRL5:
	.byte	0x5
	.quad	.LBB20
	.byte	0x4
	.uleb128 .LBB20-.LBB20
	.uleb128 .LBE20-.LBB20
	.byte	0x4
	.uleb128 .LBB23-.LBB20
	.uleb128 .LBE23-.LBB20
	.byte	0
.LLRL8:
	.byte	0x7
	.quad	.Ltext0
	.uleb128 .Letext0-.Ltext0
	.byte	0x7
	.quad	.LFB2
	.uleb128 .LFE2-.LFB2
	.byte	0
.Ldebug_ranges3:
	.section	.debug_line,"",@progbits
.Ldebug_line0:
	.section	.debug_str,"MS",@progbits,1
.LASF10:
	.string	"pipeline demo"
.LASF2:
	.string	"long unsigned int"
.LASF13:
	.string	"helper"
.LASF5:
	.string	"result"
.LASF6:
	.string	"value"
.LASF9:
	.string	"banner"
.LASF7:
	.string	"GNU C17 13.3.0 -masm=intel -mtune=generic -march=x86-64 -g -O2 -fno-pic -fno-asynchronous-unwind-tables -fstack-protector-strong -fstack-clash-protection -fcf-protection"
.LASF4:
	.string	"global_seed"
.LASF11:
	.string	"main"
.LASF12:
	.string	"compute"
.LASF3:
	.string	"char"
.LASF8:
	.string	"Point"
	.section	.debug_line_str,"MS",@progbits,1
.LASF0:
	.string	"public/samples/src/pipeline/pipeline.c"
.LASF1:
	.string	"."
	.ident	"GCC: (Ubuntu 13.3.0-6ubuntu2~24.04.2) 13.3.0"
	.section	.note.GNU-stack,"",@progbits
	.section	.note.gnu.property,"a"
	.align 8
	.long	1f - 0f
	.long	4f - 1f
	.long	5
0:
	.string	"GNU"
1:
	.align 8
	.long	0xc0000002
	.long	3f - 2f
2:
	.long	0x3
3:
	.align 8
4:
