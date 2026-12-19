<?php

return [
    'header_name' => 'X-Factory',

    'connections' => [
        'factory_1' => [
            'key' => 'factory_1',
            'connection' => 'factory_1',
            'default_name' => env('FACTORY_1_NAME', 'مصنع الطنطاوي 1'),
            'default_subtitle' => env('FACTORY_1_SUBTITLE', 'للملابس الداخلية'),
            'default_address' => env('FACTORY_1_ADDRESS', 'المحلة الكبرى - المنطقة الصناعية'),
            'default_username' => env('FACTORY_1_ADMIN_USER', 'admin'),
            'default_password' => env('FACTORY_1_ADMIN_PASSWORD', '123456'),
        ],
        'factory_2' => [
            'key' => 'factory_2',
            'connection' => 'factory_2',
            'default_name' => env('FACTORY_2_NAME', 'مصنع الطنطاوي 2'),
            'default_subtitle' => env('FACTORY_2_SUBTITLE', 'للملابس الداخلية'),
            'default_address' => env('FACTORY_2_ADDRESS', 'المحلة الكبرى - المنطقة الصناعية'),
            'default_username' => env('FACTORY_2_ADMIN_USER', 'admin'),
            'default_password' => env('FACTORY_2_ADMIN_PASSWORD', '123456'),
        ],
    ],
];
