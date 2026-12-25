#include <stdio.h>

/* Same exports as libgreet.so.1, but linked into a library without DT_SONAME. */
const char libgreet_tag[] = "libgreet_nosoname.so";

void greet(const char *name)
{
    printf("Hello, %s! (from %s)\n", name, libgreet_tag);
}

int greet_version(void)
{
    return 12;
}
