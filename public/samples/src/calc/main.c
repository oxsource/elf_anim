extern int calc_add(int a, int b);
extern int calc_mul(int a, int b);

const char *names[] = {
    "zero",
    "one",
    "two",
};

int calc_accumulator;

int main(void)
{
    int sum = calc_add(40, 2);
    int product = calc_mul(sum, 3);

    calc_accumulator = product;

    if (names[1][0] == 'o') {
        return product;
    }

    return 0;
}
