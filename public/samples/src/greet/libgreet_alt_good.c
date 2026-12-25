#include <stdio.h>

/* Alternative build named libgreet.so.1, same SONAME and GREET_1.0 version node. */
const char libgreet_tag[] = "alt_good/libgreet.so.1";

void greet(const char *name)
{
    printf("Hello, %s! (from %s)\n", name, libgreet_tag);
}

int greet_version(void)
{
    return 777;
}
