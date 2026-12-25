#include <stdio.h>

/* LD_PRELOAD interposer: exports greet/greet_version with GREET_1.0 via greet.map. */
void greet(const char *name)
{
    printf("Hello, %s! (preempted by libgreet_preload.so)\n", name);
}

int greet_version(void)
{
    return 99;
}
