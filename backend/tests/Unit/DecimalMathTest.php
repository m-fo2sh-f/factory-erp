<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Support\Math\DecimalMath;
use InvalidArgumentException;
use PHPUnit\Framework\TestCase;

class DecimalMathTest extends TestCase
{
    public function test_handles_millions_without_float_precision_loss(): void
    {
        $a = '15000000.75';
        $b = '2499999.25';

        $this->assertSame('17500000.00', DecimalMath::addMoney($a, $b));
        $this->assertSame('12500001.50', DecimalMath::subMoney($a, $b));
        $this->assertSame('30000001.50', DecimalMath::mulMoney($a, '2'));
        $this->assertSame('3750000.19', DecimalMath::divMoney($a, '4'));
        $this->assertSame('17500000.00', DecimalMath::sumMoney([$a, $b]));
    }

    public function test_handles_fractional_dozens_weights_and_4dp_unit_costs(): void
    {
        // 7.5 dozen * 1710 = 12825.00
        $this->assertSame('12825.00', DecimalMath::mulMoney('7.500', '1710.00'));

        // 418.600 kg gross - 13.200 kg tare = 405.400 kg net
        $net = DecimalMath::subQty('418.600', '13.200');
        $this->assertSame('405.400', $net);
        $this->assertSame('418.600', DecimalMath::addQty($net, '13.200'));

        // 405.400 kg * 122.00 = 49458.80
        $this->assertSame('49458.80', DecimalMath::mulMoney($net, '122.00'));

        // 10.500 dozen * 12 pieces_per_unit = 126.000 pieces
        $this->assertSame('126.000', DecimalMath::mulQty('10.500', '12'));
        $this->assertSame('10.500', DecimalMath::divQty('126.000', '12'));
        $this->assertSame('50.000', DecimalMath::sumQty(['12.500', '25.250', '12.250']));

        // Packaging unit cost: 450.00 / 10000 tags = 0.0450 (4 decimal places)
        $this->assertSame('0.0450', DecimalMath::costPerUnit('450.00', '10000'));
        $this->assertSame('0.0450', DecimalMath::cost('0.04504'));
        $this->assertSame('12.35', DecimalMath::money('12.345'));
        $this->assertSame('12.346', DecimalMath::qty('12.3456'));
    }

    public function test_compares_at_full_precision_and_keeps_min_commutative(): void
    {
        $this->assertSame('10.00', DecimalMath::min('10.009', '10.001', 2));
        $this->assertSame('10.00', DecimalMath::min('10.001', '10.009', 2));
        $this->assertSame('-10.01', DecimalMath::min('-10.001', '-10.009', 2));

        $this->assertFalse(DecimalMath::isZero('0.0005'));
        $this->assertTrue(DecimalMath::isZero('-0.000'));
        $this->assertTrue(DecimalMath::isPositive('0.0005'));
        $this->assertTrue(DecimalMath::isNegative('-0.0005'));
        $this->assertTrue(DecimalMath::gt('405.4009', '405.4001'));
        $this->assertTrue(DecimalMath::gte('405.400', '405.4'));
        $this->assertTrue(DecimalMath::lt('-10.009', '-10.001'));
        $this->assertTrue(DecimalMath::lte('10.000', '10.0000'));
        $this->assertTrue(DecimalMath::eq('0.000', '-0'));
    }

    public function test_handles_high_precision_without_premature_internal_truncation(): void
    {
        $this->assertSame('0.66666667', DecimalMath::div('2', '3', 8));
        $this->assertSame('33.3333333333', DecimalMath::div('100', '3', 10));
        $this->assertSame('0.0000000005', DecimalMath::mul('0.00001', '0.00005', 10));
        $this->assertSame('0.00000001', DecimalMath::add('0.000000005', '0.000000005', 8));
        $this->assertSame('0.00000001', DecimalMath::sum(['0.000000005', '0.000000005'], 8));
    }

    public function test_symmetric_half_up_rounding_and_normalization(): void
    {
        $this->assertSame('10.01', DecimalMath::roundHalfUp('10.005', 2));
        $this->assertSame('10.00', DecimalMath::roundHalfUp('10.0049', 2));
        $this->assertSame('-10.01', DecimalMath::roundHalfUp('-10.005', 2));
        $this->assertSame('-0.01', DecimalMath::roundHalfUp('-0.005', 2));
        $this->assertSame('0.00', DecimalMath::roundHalfUp('-0.001', 2));
        $this->assertSame('11', DecimalMath::roundHalfUp('10.5', 0));
        $this->assertSame('10000000.00', DecimalMath::roundHalfUp('9999999.995', 2));

        $this->assertSame('0.5', DecimalMath::normalize('.5'));
        $this->assertSame('-0.5', DecimalMath::normalize('-.5'));
        $this->assertSame('42.50', DecimalMath::normalize('0042.50'));
    }

    public function test_throws_on_zero_division(): void
    {
        $this->expectException(InvalidArgumentException::class);
        DecimalMath::div('100.00', '0.000');
    }

    public function test_throws_on_negative_scale(): void
    {
        $this->expectException(InvalidArgumentException::class);
        DecimalMath::roundHalfUp('10.00', -1);
    }

    public function test_throws_on_empty_string(): void
    {
        $this->expectException(InvalidArgumentException::class);
        DecimalMath::normalize('   ');
    }

    public function test_throws_on_scientific_notation(): void
    {
        $this->expectException(InvalidArgumentException::class);
        DecimalMath::normalize('1e5');
    }

    public function test_throws_on_trailing_dot_or_alpha_characters(): void
    {
        $this->expectException(InvalidArgumentException::class);
        DecimalMath::normalize('12.34abc');
    }

    public function test_throws_on_trailing_decimal_point_only(): void
    {
        $this->expectException(InvalidArgumentException::class);
        DecimalMath::normalize('10.');
    }
}
