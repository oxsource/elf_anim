/*
 * A runnable teaching layout for tiny:
 *   - three PT_LOAD segments: text (RX), rodata (R), data+bss (RW)
 *   - each segment starts on a 0x1000 page, with congruent file offsets
 *   - two MEMORY regions (ROM for code/rodata, RAM for data/bss)
 *
 * Build:
 *   gcc -nostdlib -static -no-pie -Wl,-T,link_flat.ld -Wl,-e,_start ...
 */
ENTRY(_start)

MEMORY
{
    ROM (rx) : ORIGIN = 0x400000, LENGTH = 0x2000
    RAM (rw) : ORIGIN = 0x402000, LENGTH = 0x2000
}

PHDRS
{
    text   PT_LOAD FLAGS(5); /* PF_R | PF_X */
    rodata PT_LOAD FLAGS(4); /* PF_R */
    data   PT_LOAD FLAGS(6); /* PF_R | PF_W */
}

SECTIONS
{
    . = 0x400000;
    .text : {
        *(.text .text.*)
    } > ROM :text

    .rodata ALIGN(0x1000) : {
        *(.rodata .rodata.*)
    } > ROM :rodata

    . = 0x402000;
    .data : {
        *(.data .data.*)
    } > RAM :data

    .bss (NOLOAD) : {
        *(.bss .bss.*)
        *(COMMON)
    } > RAM :data

    /DISCARD/ : {
        *(.comment)
        *(.note.GNU-stack)
        *(.note.gnu.property)
        *(.eh_frame*)
    }
}
