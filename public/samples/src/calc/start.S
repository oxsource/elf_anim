    .section .note.GNU-stack,"",@progbits

    .text
    .globl _start
    .type _start, @function
_start:
    call main
    movl %eax, %edi
    movl $60, %eax
    syscall
    hlt
    .size _start, . - _start
