/*
 * A deliberately "packed" teaching layout:
 *   - no MEMORY, no PHDRS, no page alignment
 *   - .text / .rodata / .data / .bss all land in the same 0x400000 page
 *   - GNU ld therefore merges everything into ONE PT_LOAD with RWX flags
 *     and prints: "warning: ... has a LOAD segment with RWX permissions"
 *
 * Compare with link_flat.ld (three LOAD segments, page aligned).
 */
ENTRY(_start)

SECTIONS
{
    . = 0x400000;

    .text : {
        *(.text .text.*)
    }

    .rodata : {
        *(.rodata .rodata.*)
    }

    .data : {
        *(.data .data.*)
    }

    .bss : {
        *(.bss .bss.*)
        *(COMMON)
    }

    /DISCARD/ : {
        *(.comment)
        *(.note.GNU-stack)
        *(.note.gnu.property)
        *(.eh_frame*)
    }
}
