#include <stdio.h>

const char libgreet_tag[] = "libgreet.so.1";
static const char internal_note[] = "not exported";

void greet(const char *name)
{
    printf("Hello, %s! (from %s)\n", name, libgreet_tag);
}

int greet_version(void)
{
    return (int)(sizeof(internal_note) - 1);
}
