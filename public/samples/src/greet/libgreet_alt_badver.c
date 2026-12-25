#include <stdio.h>

/* Built with greet_v2.map: exports greet/greet_version under GREET_2.0 only. */
const char libgreet_tag[] = "alt_badver/libgreet.so.1";

void greet(const char *name)
{
    printf("Hello, %s! (from %s)\n", name, libgreet_tag);
}

int greet_version(void)
{
    return 200;
}
