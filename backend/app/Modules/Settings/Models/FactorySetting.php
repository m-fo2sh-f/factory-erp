<?php

declare(strict_types=1);

namespace App\Modules\Settings\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

#[Fillable(['factory_name', 'subtitle', 'phones', 'address', 'invoice_footer_notes'])]
class FactorySetting extends Model
{
    protected $table = 'factory_settings';
}
