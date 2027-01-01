//What a full trade-up costs and could make, in USD.
//
//  inputPrices - the price of each skin put in, or null where there isn't one
//  outcomes    - each possible result as { price, probability }, where price can be null too
//
//A missing price is not $0. Without every input's price there's no cost, and without the cost and every result's
//price there's no profit, so those come back as null rather than as a number that looks right and isn't.
export function tradeupMoney(inputPrices, outcomes) {
    if (inputPrices.includes(null)) return { cost: null, profit: null };
    const cost = inputPrices.reduce((sum, price) => sum + price, 0);
    if (outcomes.some(({ price }) => price === null)) return { cost, profit: null };

    const prices = outcomes.map(({ price }) => price);
    const expectedValue = outcomes.reduce((sum, { price, probability }) => sum + (probability ?? 0) * price, 0);
    //rounded one by one, so it's the total of the odds shown on the cards
    const chance = outcomes.filter(({ price }) => price > cost)
        .reduce((sum, { probability }) => sum + Number(((probability ?? 0) * 100).toFixed(2)), 0);

    return {
        cost,
        profit: {
            chance: chance.toFixed(2),
            profitability: cost > 0 ? (expectedValue / cost * 100).toFixed(2) : 0,
            average: expectedValue - cost,
            max: prices.length ? Math.max(...prices) - cost : 0,
            min: prices.length ? Math.min(...prices) - cost : 0,
        },
    };
}
