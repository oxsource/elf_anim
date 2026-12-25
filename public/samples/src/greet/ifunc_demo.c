#include <stdio.h>

/* GNU IFUNC: the resolver runs at load time and the dynamic linker writes the
 * chosen implementation address into the GOT slot (R_X86_64_IRELATIVE). */
static int version_impl(void)
{
    return 42;
}

static void *resolve_version(void)
{
    return (void *)version_impl;
}

static int current_version(void) __attribute__((ifunc("resolve_version")));

int main(void)
{
    printf("ifunc_version=%d\n", current_version());
    return 0;
}
