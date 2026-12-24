/*
 * A bare-metal style layout that deliberately separates LMA and VMA:
 *   - code and rodata live in ROM at 0x400000
 *   - data has its VMA in RAM at 0x410000, but its load image (LMA, AT>) in ROM
 *   - bss follows data in RAM, is NOLOAD and gets its own PHDR so the AT> data
 *     segment is not mixed with a zero-fill section. GNU ld records its LMA
 *     right after .data's LMA in ROM.
 *
 * This is a layout-only teaching sample: Linux's ELF loader uses p_vaddr and
 * p_offset, so this file is NOT intended to be executed on Linux. Inspect it
 * with `readelf -lW` to compare p_paddr (LMA) with p_vaddr (VMA).
 */
ENTRY(_start)

MEMORY
{
    ROM (rx) : ORIGIN = 0x400000, LENGTH = 0x2000
    RAM (rw) : ORIGIN = 0x410000, LENGTH = 0x2000
}

PHDRS
{
    text   PT_LOAD FLAGS(5); /* PF_R | PF_X */
    rodata PT_LOAD FLAGS(4); /* PF_R */
    data   PT_LOAD FLAGS(6); /* PF_R | PF_W */
    bss    PT_LOAD FLAGS(6); /* PF_R | PF_W */
}

SECTIONS
{
    .text : {
        *(.text .text.*)
    } > ROM :text

    .rodata ALIGN(0x1000) : {
        *(.rodata .rodata.*)
    } > ROM :rodata

    .data : {
        *(.data .data.*)
    } > RAM AT> ROM :data

    .bss (NOLOAD) : {
        *(.bss .bss.*)
        *(COMMON)
    } > RAM :bss

    /DISCARD/ : {
        *(.comment)
        *(.note.GNU-stack)
        *(.note.gnu.property)
        *(.eh_frame*)
    }
}
