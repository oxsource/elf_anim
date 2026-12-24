/*
 * The same packed placement as link_merge.ld, but ROM is only 0x20 bytes.
 * The output sections need 0x90 bytes altogether, so GNU ld rejects the link:
 *   section `.text' will not fit in region `ROM'
 *   region `ROM' overflowed by 112 bytes
 *
 * The failed link is recorded in the manifest as a scenario (no output file).
 */
ENTRY(_start)

MEMORY
{
    ROM (rx) : ORIGIN = 0x400000, LENGTH = 0x20
}

SECTIONS
{
    . = 0x400000;

    .text : {
        *(.text .text.*)
    } > ROM

    .rodata : {
        *(.rodata .rodata.*)
    } > ROM

    .data : {
        *(.data .data.*)
    } > ROM

    .bss : {
        *(.bss .bss.*)
        *(COMMON)
    } > ROM

    /DISCARD/ : {
        *(.comment)
        *(.note.GNU-stack)
        *(.note.gnu.property)
        *(.eh_frame*)
    }
}
