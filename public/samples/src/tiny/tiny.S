    .section .note.GNU-stack,"",@progbits

    .section .rodata
message:
    .ascii "hello from tiny\n"
    .set message_len, . - message

    .section .data
    .balign 8
magic:
    .quad 0x1122334455667788

    .section .bss
    .balign 16
scratch:
    .zero 64

    .section .text
    .globl _start
    .type _start, @function
_start:
    mov $1, %rax
    mov $1, %rdi
    lea message(%rip), %rsi
    mov $message_len, %rdx
    syscall

    mov $60, %rax
    xor %rdi, %rdi
    syscall
    .size _start, . - _start
